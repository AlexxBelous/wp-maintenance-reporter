require( 'dotenv' ).config();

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
		console.error( 'Failed to parse WP_SITES:' );
		console.error( 'Value:', sitesJson );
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
		return;
	}

	data.updates.forEach( ( plugin ) => {
		console.log(
			`${plugin.name}: ${plugin.current_version} to ${plugin.new_version}`
		);
	} );

	console.log( `\nTotal updates: ${data.total}` );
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

	let failedSites = 0;

	console.log( `Checking ${sites.length} WordPress site(s)...` );

	for ( const site of sites ) {
		try {
			await checkSite( site );
		} catch ( error ) {
			failedSites++;

			console.error( `\n${site.url}` );
			console.error( '─'.repeat( 50 ) );
			console.error( `Error: ${error.message}` );
		}
	}

	console.log( '\n' + '='.repeat( 50 ) );
	console.log( 'CHECK SUMMARY' );
	console.log( '='.repeat( 50 ) );
	console.log( `Total sites: ${sites.length}` );
	console.log( `Successful: ${sites.length - failedSites}` );
	console.log( `Failed: ${failedSites}` );

	if ( failedSites > 0 ) {
		process.exitCode = 1;
	}
}

main();
