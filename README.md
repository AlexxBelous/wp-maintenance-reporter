# WP Maintenance Reporter

A tool for automatically collecting WordPress plugin update information and writing the results to Google Sheets.

## How It Works

1. **Select a client spreadsheet** in GitHub Actions (dropdown menu).
2. **The application reads website URLs** from row 3 of the selected spreadsheet.
3. **Checks each website** using the WordPress REST API.
4. **Writes the results** back to the spreadsheet (rows 5–31).

## Quick Start

### 1. Configure GitHub Secrets

In your repository, go to **Settings → Secrets and variables → Actions**.

| Secret                       | Description                                | Example                                                     |
| ---------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| `WP_DEFAULT_USERNAME`        | Shared WordPress username                  | `support@website-ticket.com`                                |
| `WP_CREDENTIALS`             | JSON containing passwords for each website | `{"https://site1.com":"pass1","https://site2.com":"pass2"}` |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Google service account JSON key            | `{"type":"service_account",...}`                            |

### 2. Add a New Spreadsheet

Edit `.github/workflows/check-updates.yml`:

```yaml
options:
  - "Client Name - SPREADSHEET_ID"
  - "New Client - 1xxxxxxxxxxxxxxxxxx" # ← Add your client here
```

### 3. Run the Workflow

1. Go to **Actions → Check WordPress Plugin Updates**.
2. Click **Run workflow**.
3. Select a spreadsheet from the dropdown menu.
4. Click the green **Run workflow** button.

## Google Sheets Structure

| Row  | Content                                   |
| ---- | ----------------------------------------- |
| 1    | Header (optional)                         |
| 2    | Website name                              |
| 3    | **Website URL** ← Read by the application |
| 4    | Checkbox                                  |
| 5–31 | Plugins (written by the application)      |

**Sheet naming:** The application uses the most recent sheet based on its date (e.g., `Nov 08, 2026`).

## Local Development

```bash
# Install dependencies
npm install

# Copy the configuration file
cp .env.example .env

# Add your actual credentials to .env

# Start the application
npm start
```

## WordPress Plugin

The plugin from `wordpress-plugin/wp-maintenance-reporter/` must be installed on each WordPress website.

API endpoint:

`GET /wp-json/wp-maintenance-reporter/v1/updates`

## License

ISC
