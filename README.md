# Way2Plot

A Python rebuild of the original Way2Plot chart editor. Flask serves the editor, Matplotlib renders charts in memory and SQLite keeps editable data in a private gallery for each account.

## Run locally

Use Python 3.12 and Git with access to this private repository.

### Windows PowerShell

```powershell
git clone https://github.com/sanket082/way2plot-python.git
cd way2plot-python
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

### macOS or Linux

```sh
git clone https://github.com/sanket082/way2plot-python.git
cd way2plot-python
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

Open [Way2Plot](http://127.0.0.1:5000). Stop with Ctrl+C. The app creates its database and signing key inside `instance/` on first launch. Keep this directory private and back it up to preserve accounts and charts.

## Make a chart

1. Choose a chart tile on the homepage. Edit the example or import a simple two-column UTF-8 CSV under 100 KB. Use plain labels without embedded commas or quotes, followed by decimal numbers. An optional header is detected when the second field is nonnumeric.
2. Choose Line, Bar, Area, Pie or Scatter. Scatter requires numeric X values. Pie accepts up to 20 nonnegative values with a positive total. Other types accept up to 200 rows.
3. Set the title, axis labels and color. Download PNG or SVG without an account.
4. Register to save. Open **My charts** to edit or delete. Saving an existing chart updates it. Click the logo to return home and choose another tile.

```csv
Month,Orders
Jan,145
Feb,218
Mar,182
```

## Accounts and optional mail

Default local mode activates new accounts immediately. To require verification on new registrations and enable password recovery, configure these environment variables before starting the app.

- `SMTP_HOST` and `MAIL_FROM` are required for email. Use a server that supports STARTTLS.
- `SMTP_PORT` defaults to 587. Set `SMTP_USER` and `SMTP_PASSWORD` if the server requires authentication.
- `APP_URL` defaults to http://127.0.0.1:5000. Set this to the trusted base URL for email links.
- `SECRET_KEY` optionally overrides the local signing key.

Recovery and activation links expire in 30 minutes. The recovery form can resend verification for inactive accounts. Never commit credentials.

This is a local development app. Before public deployment, use a production WSGI server, HTTPS, secure cookies, rate limits and protected logs that omit recovery URLs. This project starts with an empty database and does not migrate legacy MySQL records.

## Tests

From the activated environment, run the following commands. On Windows substitute `.\.venv\Scripts\python.exe` for `python` if needed.

```sh
python -m pip install pytest
python -m pytest -q
```

Tests use temporary databases and mocked SMTP.

## Draw a database schema

Open **Database stencil** from the header or the sixth home tile. Start from the example or click **Clear** for a blank canvas.

- Choose **+ Table**, name the table and add columns with their data types. Mark primary and foreign keys with PK and FK.
- Drag a title to move the table. Use **Edit** to rename or remove tables and columns.
- Click a column in each table to draw a connection. Click a line to remove it. Use **Undo** to reverse changes.
- The current diagram autosaves in this browser, separately for guests and each signed-in account. Browser storage is local to the site and accessible to anyone with access to that browser profile. Save JSON before switching devices or clearing storage.
- Use **Open JSON** to restore an editable diagram and **Export SVG** for a scalable illustration. Diagrams are visual only and do not modify a database.
