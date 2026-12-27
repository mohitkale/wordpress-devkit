<?php
/**
 * Plugin Name:       Acme Forms
 * Description:       Adds a short contact form with a shortcode.
 * Version:           1.0.0
 * Requires at least: 6.6
 * Requires PHP:      8.3
 * Author:            Acme Forms Contributors
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       acme-forms
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once plugin_dir_path( __FILE__ ) . 'includes/class-acme-forms.php';

add_shortcode( 'acme_forms', array( 'Acme_Forms', 'render' ) );
