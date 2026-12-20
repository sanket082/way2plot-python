from unittest.mock import patch

import pytest
from app import app

DATA = dict(kind='Line', color='#4433ee', title='Orders', x='Month', y='Sales',
            rows=[['1', 10.5], ['2', 18]])
USER = dict(email='test@example.org', password='local-test-only')


@pytest.fixture
def client(tmp_path, monkeypatch):
    for k, v in dict(DATABASE=tmp_path/'test.db', TESTING=True, SMTP_HOST=None,
                     WTF_CSRF_ENABLED=False).items():
        monkeypatch.setitem(app.config, k, v)
    return app.test_client()


@pytest.mark.parametrize('kind', ['Line','Pie','Bar','Area','Scatter'])
@pytest.mark.parametrize('fmt', ['png','svg'])
def test_render(client, kind, fmt):
    result = client.post('/plot/'+fmt, json=dict(DATA, kind=kind))
    assert result.status_code == 200
    assert result.data.startswith(b'\x89PNG') if fmt == 'png' else b'<svg' in result.data


def test_gallery(client):
    assert client.post('/plot/save', json=DATA).status_code == 401
    client.post('/account/register', data=USER)
    cid = client.post('/plot/save', json=DATA).json['id']
    assert b'Orders' in client.get('/gallery').data
    client.post('/plot/save', json=dict(DATA, id=cid, title='Updated'))
    assert b'Updated' in client.get(f'/edit/{cid}').data
    other = app.test_client()
    other.post('/account/register', data=dict(USER, email='other@example.org'))
    assert other.get(f'/edit/{cid}').status_code == 404
    assert other.post(f'/delete/{cid}').status_code == 404
    assert other.post('/plot/save', json=dict(DATA, id=cid)).status_code == 404
    client.post(f'/delete/{cid}')
    assert client.get(f'/edit/{cid}').status_code == 404


def test_accounts(client, monkeypatch):
    monkeypatch.setitem(app.config, 'SMTP_HOST', 'test.invalid')
    monkeypatch.setenv('MAIL_FROM', 'test@example.org')
    with patch('app.smtplib.SMTP') as smtp:
        def link():
            email = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]
            return email.get_content().strip().splitlines()[-1]
        client.post('/account/register', data=USER)
        verify = link()
        assert client.post('/account/login', data=USER).status_code == 200
        assert client.post(verify).status_code == 302
        assert client.post(verify).status_code == 400
        assert client.post('/account/login', data=USER).status_code == 302
        client.post('/account/forgot', data={'email':USER['email']})
        reset = link()
        new = dict(USER, password='replacement-test')
        assert client.post(reset, data=new).status_code == 302
        assert client.post(reset, data=new).status_code == 400
        assert client.post('/account/login', data=new).status_code == 302
        assert client.post('/account/change', data=dict(USER, current=new['password'])).status_code == 302
        assert client.post('/account/login', data=USER).status_code == 302


@pytest.mark.parametrize('rows', [[], [['a', -1]], [['a', 0]], [['a', 'nan']], [['a', 1]]*21])
def test_invalid_pie(client, rows):
    assert client.post('/plot/png', json=dict(DATA, kind='Pie', rows=rows)).status_code == 400


def test_home_and_stencil(client):
    home = client.get('/').text
    for kind in ('Line','Pie','Bar','Area','Scatter'):
        url = '/studio?kind=' + kind
        assert url in home
        assert f'data-kind="{kind}"' in client.get(url).text
    assert client.get('/studio?kind=Missing').status_code == 404
    assert 'href="/stencil"' in home
    assert 'id="canvas"' in client.get('/stencil').text
