<?php
/**
 * Removes the plugin's data.
 *
 * @package AcmeForms
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'acme_forms_settings' );
