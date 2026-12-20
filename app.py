import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
from email.message import EmailMessage
from pathlib import Path

from flask import Flask, abort, flash, g, redirect, render_template, request, session
from flask_wtf import CSRFProtect
from itsdangerous import URLSafeTimedSerializer, BadData
from werkzeug.security import generate_password_hash, check_password_hash

from charts import validate, render

app = Flask(__name__)
folder = Path(app.instance_path)
folder.mkdir(exist_ok=True)
key = folder / 'secret'
if not key.exists():
    key.write_text(secrets.token_hex(32))
app.config.update(SECRET_KEY=os.getenv('SECRET_KEY') or key.read_text(),
                  DATABASE=folder / 'charts.sqlite', MAX_CONTENT_LENGTH=256000,
                  SESSION_COOKIE_SAMESITE='Lax', SMTP_HOST=os.getenv('SMTP_HOST'))
CSRFProtect(app)


@app.before_request
def connect():
    g.db = sqlite3.connect(app.config['DATABASE'])
    g.db.row_factory = sqlite3.Row
    g.db.executescript("""
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY, email TEXT UNIQUE, password TEXT,
          active INTEGER, version INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS charts(
          id INTEGER PRIMARY KEY, owner INTEGER, data TEXT, updated TEXT);
    """)
    g.user = g.db.execute('SELECT * FROM users WHERE id=? AND version=?',
                          (session.get('uid'), session.get('version'))).fetchone()


@app.teardown_request
def close(error):
    if 'db' in g:
        g.db.close()


def write(sql, *args):
    with g.db:
        return g.db.execute(sql, args).lastrowid


def mail_link(user, action):
    signer = URLSafeTimedSerializer(app.secret_key, salt=action)
    token = signer.dumps([user['id'], user['version']])
    base = os.getenv('APP_URL', 'http://127.0.0.1:5000').rstrip('/')
    msg = EmailMessage()
    msg['From'] = os.environ['MAIL_FROM']
    msg['To'] = user['email']
    msg['Subject'] = 'Way2Plot · ' + action.capitalize() + ' your account'
    msg.set_content(f'Open this link within 30 minutes to {action} your account.\n{base}/{action}/{token}')
    with smtplib.SMTP(app.config['SMTP_HOST'], int(os.getenv('SMTP_PORT', '587')), timeout=10) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if os.getenv('SMTP_USER'):
            smtp.login(os.environ['SMTP_USER'], os.environ['SMTP_PASSWORD'])
        smtp.send_message(msg)


@app.post('/logout')
def logout():
    session.clear()
    return redirect('/')


@app.route('/account/<action>', methods=['GET', 'POST'])
def account(action):
    if action not in ('register', 'login', 'forgot', 'change'):
        abort(404)
    if action == 'change' and not g.user:
        return redirect('/account/login')
    if request.method == 'POST':
        email = request.form.get('email', '').strip().lower()
        password = request.form.get('password', '')
        user = g.db.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
        if action != 'change' and (len(email) > 254 or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email)):
            flash('Enter a valid email address.')
        elif action == 'forgot':
            if not app.config['SMTP_HOST']:
                flash('Email recovery requires SMTP setup. See README.')
            else:
                if user:
                    mail_link(user, 'reset' if user['active'] else 'verify')
                flash('If registered, check your inbox for a link.')
        elif not 10 <= len(password) <= 256:
            flash('Use 10 to 256 characters.')
        elif action == 'change':
            if check_password_hash(g.user['password'], request.form['current']):
                write('UPDATE users SET password=?,version=version+1 WHERE id=?',
                      generate_password_hash(password), g.user['id'])
                session.clear()
                return redirect('/account/login')
            flash('Check your current password.')
        elif action == 'register' and not user:
            uid = write('INSERT INTO users(email,password,active) VALUES (?,?,?)',
                        email, generate_password_hash(password), not app.config['SMTP_HOST'])
            if app.config['SMTP_HOST']:
                mail_link(g.db.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone(), 'verify')
                flash('Check your email to activate your account.')
                return redirect('/account/login')
            session.clear()
            session.update(uid=uid, version=0)
            return redirect('/studio')
        elif action == 'login' and user and user['active'] and check_password_hash(user['password'], password):
            session.clear()
            session.update(uid=user['id'], version=user['version'])
            return redirect('/studio')
        else:
            flash('Check your details or use account recovery.')
    return render_template('account.html', action=action)


@app.route('/<action>/<token>', methods=['GET', 'POST'])
def confirm(action, token):
    if action not in ('verify', 'reset'):
        abort(404)
    try:
        uid, version = URLSafeTimedSerializer(app.secret_key, salt=action).loads(token, max_age=1800)
    except BadData:
        abort(400)
    if request.method == 'POST':
        password = request.form.get('password', '')
        if action == 'reset' and not 10 <= len(password) <= 256:
            abort(400)
        with g.db:
            result = g.db.execute("""UPDATE users SET active=1,version=version+1,
                password=COALESCE(?,password) WHERE id=? AND version=?""",
                (generate_password_hash(password) if action == 'reset' else None, uid, version))
            if not result.rowcount:
                abort(400)
        session.clear()
        flash('Account updated. Please sign in.')
        return redirect('/account/login')
    return render_template('account.html', action=action)


def owned(cid):
    if not g.user:
        abort(401)
    row = g.db.execute('SELECT data FROM charts WHERE id=? AND owner=?', (cid, g.user['id'])).fetchone()
    if not row:
        abort(404)
    return json.loads(row['data'])


KINDS = ('Line', 'Pie', 'Bar', 'Area', 'Scatter')


@app.get('/')
def home():
    return render_template('home.html', kinds=KINDS)


@app.get('/stencil')
def stencil():
    return render_template('stencil.html')


@app.get('/studio')
@app.get('/edit/<int:cid>')
def editor(cid=None):
    kind = request.args.get('kind', 'Line')
    if kind not in KINDS:
        abort(404)
    return render_template('editor.html', kinds=KINDS, kind=kind, cid=cid, chart=owned(cid) if cid else None)


@app.get('/gallery')
def gallery():
    if not g.user:
        return redirect('/account/login')
    rows = g.db.execute('SELECT * FROM charts WHERE owner=? ORDER BY updated DESC,id DESC', (g.user['id'],))
    return render_template('gallery.html', charts=[(r['id'], json.loads(r['data']), r['updated']) for r in rows])


@app.post('/delete/<int:cid>')
def delete(cid):
    owned(cid)
    write('DELETE FROM charts WHERE id=? AND owner=?', cid, g.user['id'])
    return redirect('/gallery')


@app.post('/plot/<action>')
def plot(action):
    try:
        data = validate(request.get_json())
    except (TypeError, KeyError, ValueError, OverflowError):
        return 'Check labels and numbers. Pie values must be nonnegative with a positive total.', 400
    if action in ('png', 'svg'):
        return render(data, action), {'Content-Type': 'image/png' if action == 'png' else 'image/svg+xml',
                                      'Cache-Control': 'no-store'}
    if action != 'save':
        abort(404)
    if not g.user:
        abort(401)
    cid = request.get_json().get('id')
    if cid is not None:
        if type(cid) is not int:
            abort(400)
        owned(cid)
        write('UPDATE charts SET data=?,updated=CURRENT_TIMESTAMP WHERE id=? AND owner=?',
              json.dumps(data), cid, g.user['id'])
    else:
        cid = write('INSERT INTO charts(owner,data,updated) VALUES(?,?,CURRENT_TIMESTAMP)',
                    g.user['id'], json.dumps(data))
    return {'id': cid}


if __name__ == '__main__':
    app.run()
