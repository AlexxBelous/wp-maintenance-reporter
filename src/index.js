require( 'dotenv' ).config();

const GoogleSheets = require( './services/google-sheets' );

const API_ENDPOINT = '/wp-json/wp-maintenance-reporter/v1/updates';
const TIMEOUT = 30000;

/**
 * Получает credentials для сайтов из переменных окружения
 * Формат WP_CREDENTIALS: JSON объект { "url": { "username": "...", "app_password": "..." }, ... }
 * или { "url": "app_password", ... } если username общий (WP_DEFAULT_USERNAME)
 */
function getCredentials() {
	const credentialsJson = process.env.WP_CREDENTIALS;
	const defaultUsername = process.env.WP_DEFAULT_USERNAME;

	if ( !credentialsJson ) {
		throw new Error( 'WP_CREDENTIALS environment variable is missing.' );
	}

	let credentials;

	try {
		credentials = JSON.parse( credentialsJson );
	} catch ( error ) {
		throw new Error( 'WP_CREDENTIALS contains invalid JSON: ' + error.message );
	}

	if ( !credentials || typeof credentials !== 'object' ) {
		throw new Error( 'WP_CREDENTIALS must be a valid JSON object.' );
	}

	return { credentials, defaultUsername };
}

/**
 * Находит credentials для конкретного сайта по URL
 */
function findCredentialsForSite( url, credentials, defaultUsername ) {
	// Нормализуем URL для поиска (убираем протокол и trailing slash)
	const normalizeUrl = ( u ) => u
		.toLowerCase()
		.replace( /^https?:\/\//, '' )
		.replace( /\/$/, '' )
		.trim();

	const normalizedSearchUrl = normalizeUrl( url );

	// Ищем по всем ключам в credentials
	for ( const [ credUrl, credValue ] of Object.entries( credentials ) ) {
		if ( normalizeUrl( credUrl ) === normalizedSearchUrl ) {
			// Если значение - строка, это app_password (username берём из defaultUsername)
			if ( typeof credValue === 'string' ) {
				if ( !defaultUsername ) {
					throw new Error(
						`Found app_password for ${url}, but WP_DEFAULT_USERNAME is not set.`
					);
				}
				return {
					username: defaultUsername,
					app_password: credValue
				};
			}
			// Если значение - объект, берём username и app_password из него
			if ( typeof credValue === 'object' && credValue.app_password ) {
				return {
					username: credValue.username || defaultUsername,
					app_password: credValue.app_password
				};
			}
		}
	}

	return null; // Credentials не найдены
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
	const spreadsheetId = process.env.SPREADSHEET_ID;
	const serviceAccountKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

	// Проверяем обязательные переменные
	if ( !spreadsheetId ) {
		console.error( '❌ SPREADSHEET_ID не указан. Выберите таблицу при запуске workflow.' );
		process.exitCode = 1;
		return;
	}

	if ( !serviceAccountKey ) {
		console.error( '❌ GOOGLE_SERVICE_ACCOUNT_KEY не указан.' );
		process.exitCode = 1;
		return;
	}

	// Получаем credentials
	let credentials, defaultUsername;
	try {
		( { credentials, defaultUsername } = getCredentials() );
	} catch ( error ) {
		console.error( `❌ Ошибка конфигурации: ${error.message}` );
		process.exitCode = 1;
		return;
	}

	console.log( '\n' + '='.repeat( 60 ) );
	console.log( '🚀 WP MAINTENANCE REPORTER' );
	console.log( '='.repeat( 60 ) );
	console.log( `📊 Таблица: ${spreadsheetId}` );

	// Аутентификация в Google Sheets
	try {
		await GoogleSheets.authenticate( serviceAccountKey );
	} catch ( error ) {
		console.error( `❌ Ошибка аутентификации Google Sheets: ${error.message}` );
		process.exitCode = 1;
		return;
	}

	// Получаем список сайтов из таблицы
	let sites;
	try {
		sites = await GoogleSheets.getSitesFromSheet( spreadsheetId );
	} catch ( error ) {
		console.error( `❌ Ошибка чтения сайтов из таблицы: ${error.message}` );
		process.exitCode = 1;
		return;
	}

	console.log( '\n' + '='.repeat( 60 ) );
	console.log( `📋 Найдено ${sites.length} сайтов для проверки` );
	console.log( '='.repeat( 60 ) );

	let failedSites = 0;
	let successfulSites = 0;
	let skippedSites = 0;

	for ( const site of sites ) {
		console.log( `\n${'─'.repeat( 60 )}` );
		console.log( `🌐 ${site.url} (колонка ${site.columnLetter})` );
		console.log( '─'.repeat( 60 ) );

		// Ищем credentials для этого сайта
		const siteCreds = findCredentialsForSite( site.url, credentials, defaultUsername );

		if ( !siteCreds ) {
			console.warn( `⚠️ Credentials не найдены для ${site.url} — пропускаю` );
			skippedSites++;

			// Записываем в таблицу что credentials не найдены
			try {
				await GoogleSheets.clearColumn( spreadsheetId, site.columnNumber );
				await GoogleSheets.writeErrorMessage(
					spreadsheetId,
					site.columnNumber,
					'Credentials не найдены в WP_CREDENTIALS'
				);
			} catch ( sheetsError ) {
				// Игнорируем ошибки записи
			}
			continue;
		}

		try {
			const updates = await checkSite( {
				url: site.url,
				username: siteCreds.username,
				app_password: siteCreds.app_password
			} );

			successfulSites++;

			// Очищаем и записываем результаты
			try {
				await GoogleSheets.clearColumn( spreadsheetId, site.columnNumber );

				if ( updates && updates.length > 0 ) {
					await GoogleSheets.writeResults(
						spreadsheetId,
						site.columnNumber,
						updates
					);
				} else {
					console.log( `✅ Обновлений нет — колонка очищена` );
				}
			} catch ( sheetsError ) {
				console.error( `⚠️ Ошибка записи в Google Sheets: ${sheetsError.message}` );
			}
		} catch ( error ) {
			failedSites++;
			console.error( `❌ Ошибка: ${error.message}` );

			// Записываем ошибку в таблицу
			try {
				await GoogleSheets.clearColumn( spreadsheetId, site.columnNumber );
				await GoogleSheets.writeErrorMessage(
					spreadsheetId,
					site.columnNumber,
					error.message
				);
			} catch ( sheetsError ) {
				// Игнорируем ошибки записи
			}
		}
	}

	console.log( '\n' + '='.repeat( 60 ) );
	console.log( '📊 ИТОГИ ПРОВЕРКИ' );
	console.log( '='.repeat( 60 ) );
	console.log( `   Всего сайтов:     ${sites.length}` );
	console.log( `   ✅ Успешно:        ${successfulSites}` );
	console.log( `   ❌ С ошибками:     ${failedSites}` );
	console.log( `   ⚠️  Пропущено:      ${skippedSites}` );
	console.log( '='.repeat( 60 ) );

	//if ( failedSites > 0 || skippedSites > 0 ) {
	//process.exitCode = 1;
	//}
}

main();
