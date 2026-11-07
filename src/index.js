require( 'dotenv' ).config();

const GoogleSheets = require( './services/google-sheets' );

const API_ENDPOINT = '/wp-json/wp-maintenance-reporter/v1/updates';
const TIMEOUT = 30000;

function getSites() {
	const sitesJson = process.env.WP_SITES;

	if ( !sitesJson ) {
		throw new Error( 'WP_SITES environment variable is missing.' );
	}

	let sites;

	try {
		sites = JSON.parse( sitesJson );
	} catch ( error ) {
		throw new Error( 'WP_SITES contains invalid JSON: ' + error.message );
	}

	if ( !Array.isArray( sites ) || sites.length === 0 ) {
		throw new Error( 'WP_SITES must contain a non-empty array.' );
	}

	sites.forEach( ( site, index ) => {
		const requiredFields = [ 'url', 'username', 'app_password' ];

		if (
			!site ||
			typeof site !== 'object' ||
			requiredFields.some(
				( field ) =>
					typeof site[ field ] !== 'string' ||
					!site[ field ].trim()
			)
		) {
			throw new Error(
				`Site configuration at index ${index} is invalid. Required fields: ${requiredFields.join(', ')}`
			);
		}
	} );

	return sites;
}

async function checkSite( site ) {
	const siteUrl = site.url.replace( /\/+$/, '' );
	const endpoint = `${siteUrl}${API_ENDPOINT}`;

	const credentials = Buffer
		.from( `${site.username}:${site.app_password}` )
		.toString( 'base64' );

	const response = await fetch( endpoint, {
		method: 'GET',
		headers: {
			Authorization: `Basic ${credentials}`,
			Accept: 'application/json',
		},
		signal: AbortSignal.timeout( TIMEOUT ),
	} );

	let data;

	try {
		data = await response.json();
	} catch {
		throw new Error(
			`Invalid JSON response. HTTP status: ${response.status}`
		);
	}

	if ( !response.ok ) {
		throw new Error(
			`HTTP ${response.status}: ${data.message || 'Unknown API error'}`
		);
	}

	if (
		!data ||
		!Array.isArray( data.updates ) ||
		typeof data.total !== 'number'
	) {
		throw new Error( 'Unexpected API response format.' );
	}

	console.log( `\n${site.url}` );
	console.log( '─'.repeat( 50 ) );

	if ( data.total === 0 ) {
		console.log( 'Plugins do not need updating.' );
		return [];
	}

	data.updates.forEach( ( plugin ) => {
		console.log(
			`${plugin.name}: ${plugin.current_version} to ${plugin.new_version}`
		);
	} );

	console.log( `\nTotal updates: ${data.total}` );
	return data.updates;
}

async function main() {
	let sites;

	try {
		sites = getSites();
	} catch ( error ) {
		console.error( `Configuration error: ${error.message}` );
		process.exitCode = 1;
		return;
	}

	// Проверяем наличие требуемых переменных для Google Sheets
	if ( !process.env.GOOGLE_SERVICE_ACCOUNT_KEY || !process.env.SPREADSHEET_ID ) {
		console.warn( '⚠️ Переменные Google Sheets не установлены. Будут проверены только обновления, но они не будут записаны в таблицу.' );
	}

	let failedSites = 0;
	let successfulSites = 0;

	console.log( `\nChecking ${sites.length} WordPress site(s)...\n` );
	console.log( '='.repeat( 50 ) );

	// Аутентификация в Google Sheets (если переменные установлены)
	if ( process.env.GOOGLE_SERVICE_ACCOUNT_KEY && process.env.SPREADSHEET_ID ) {
		try {
			await GoogleSheets.authenticate( process.env.GOOGLE_SERVICE_ACCOUNT_KEY );
		} catch ( error ) {
			console.error( `Configuration error: ${error.message}` );
			process.exitCode = 1;
			return;
		}
	}

	for ( const site of sites ) {
		try {
			const updates = await checkSite( site );
			successfulSites++;

			// Записываем результаты в Google Sheets если переменные установлены
			if ( process.env.GOOGLE_SERVICE_ACCOUNT_KEY && process.env.SPREADSHEET_ID ) {
				try {
					const column = await GoogleSheets.findColumnByUrl(
						process.env.SPREADSHEET_ID,
						site.url
					);

					await GoogleSheets.clearColumn(
						process.env.SPREADSHEET_ID,
						column
					);

					if ( updates && updates.length > 0 ) {
						await GoogleSheets.writeResults(
							process.env.SPREADSHEET_ID,
							column,
							updates
						);
					} else {
						await GoogleSheets.writeResults(
							process.env.SPREADSHEET_ID,
							column,
							[]
						);
						console.log( `ℹ️ В таблице отмечено, что обновлений нет` );
					}
				} catch ( sheetsError ) {
					console.error( `⚠️ Ошибка записи в Google Sheets: ${sheetsError.message}` );
				}
			}
		} catch ( error ) {
			failedSites++;

			console.error( `\n${site.url}` );
			console.error( '─'.repeat( 50 ) );
			console.error( `Error: ${error.message}` );

			// Пытаемся записать ошибку в Google Sheets
			if ( process.env.GOOGLE_SERVICE_ACCOUNT_KEY && process.env.SPREADSHEET_ID ) {
				try {
					const column = await GoogleSheets.findColumnByUrl(
						process.env.SPREADSHEET_ID,
						site.url
					);
					await GoogleSheets.writeErrorMessage(
						process.env.SPREADSHEET_ID,
						column,
						error.message
					);
				} catch ( sheetsError ) {
					// Молча игнорируем ошибки записи ошибок
				}
			}
		}
	}

	console.log( '\n' + '='.repeat( 50 ) );
	console.log( 'CHECK SUMMARY' );
	console.log( '='.repeat( 50 ) );
	console.log( `Total sites: ${sites.length}` );
	console.log( `Successful: ${successfulSites}` );
	console.log( `Failed: ${failedSites}` );

	if ( failedSites > 0 ) {
		process.exitCode = 1;
	}
}

main();
