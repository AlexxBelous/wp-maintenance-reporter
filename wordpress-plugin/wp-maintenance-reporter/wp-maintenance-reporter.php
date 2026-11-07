<?php
/**
 * Plugin Name: WP Maintenance Reporter
 * Description: Provides a secure API endpoint for retrieving WordPress plugin update information.
 * Version: 1.0.0
 * Author: WP Maintenance Reporter
 * Requires PHP: 7.4
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

/**
 * Register REST API endpoint.
 */
add_action( 'rest_api_init', 'wpmr_register_rest_routes' );

function wpmr_register_rest_routes() {

    register_rest_route(
        'wp-maintenance-reporter/v1',
        '/updates',
        array(
            'methods' => WP_REST_Server::READABLE,
            'callback' => 'wpmr_get_plugin_updates',
            'permission_callback' => 'wpmr_check_permissions',
        )
    );
}

/**
 * Check API permissions.
 */
function wpmr_check_permissions() {

    if ( ! current_user_can( 'update_plugins' ) ) {
        return new WP_Error(
            'wpmr_forbidden',
            'You do not have permission to access plugin update information.',
            array( 'status' => 403 )
        );
    }

    return true;
}

/**
 * Retrieve available plugin updates.
 */
function wpmr_get_plugin_updates() {

    if ( ! function_exists( 'get_plugins' ) ) {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
    }

    // Refresh plugin update information.
    wp_update_plugins();

    $installed_plugins = get_plugins();
    $update_data = get_site_transient( 'update_plugins' );

    $updates = array();

    if (
        ! is_object( $update_data ) ||
        empty( $update_data->response )
    ) {
        return rest_ensure_response(
            array(
                'success' => true,
                'total' => 0,
                'updates' => array(),
            )
        );
    }

    foreach ( $update_data->response as $plugin_file => $update ) {

        if ( ! isset( $installed_plugins[ $plugin_file ] ) ) {
            continue;
        }

        $plugin = $installed_plugins[ $plugin_file ];

        $updates[] = array(
            'plugin_file' => $plugin_file,
            'name' => $plugin['Name'],
            'current_version' => $plugin['Version'],
            'new_version' => $update->new_version,
        );
    }

    return rest_ensure_response(
        array(
            'success' => true,
            'total' => count( $updates ),
            'updates' => $updates,
        )
    );
}
