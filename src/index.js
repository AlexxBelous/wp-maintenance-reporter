
require('dotenv').config();

const WP_URL = process.env.WP_URL;
const WP_USERNAME = process.env.WP_USERNAME;
const WP_APP_PASSWORD = process.env.WP_APP_PASSWORD;

const API_ENDPOINT = '/wp-json/wp-maintenance-reporter/v1/updates';

async function getPluginUpdates() {
    try {
        const credentials = Buffer
            .from(`${WP_USERNAME}:${WP_APP_PASSWORD}`)
            .toString('base64');

        const response = await fetch(`${WP_URL}${API_ENDPOINT}`, {
            method: 'GET',
            headers: {
                Authorization: `Basic ${credentials}`,
                Accept: 'application/json',
            },
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                `WordPress API error: ${response.status} - ${data.message || 'Unknown error'}`
            );
        }

        console.log('\nWordPress plugin updates:\n');

        if (data.total === 0) {
            console.log('Plugins do not need updating');
            return;
        }

        data.updates.forEach((plugin) => {
            console.log(
                `${plugin.name}: ${plugin.current_version} to ${plugin.new_version}`
            );
        });

        console.log(`\nTotal: ${data.total}`);
    } catch (error) {
        console.error('\nError:', error.message);
        process.exitCode = 1;
    }
}

getPluginUpdates();

