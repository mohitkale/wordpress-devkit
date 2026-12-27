<?php
/**
 * Plugin Name: Acme Forms
 * Description: Forms.
 * Version: 1.0.0
 * License: MIT
 */

add_action( 'wp_enqueue_scripts', function () {
	wp_enqueue_script( 'acme-chart', 'https://cdn.example.net/chart.js', array(), '1.0.0', true );
	wp_enqueue_style( 'acme-font', 'https://fonts.googleapis.com/css2?family=Inter', array(), '1.0.0' );
	wp_enqueue_script( 'acme-form', plugins_url( 'form.js', __FILE__ ), array(), '1.0.0', true );
} );

add_filter( 'pre_set_site_transient_update_plugins', 'acme_forms_update' );

function acme_forms_send( $label, $tmp ) {
	ini_set( 'memory_limit', '-1' );
	$handle = curl_init( 'https://api.example.net/send' );
	move_uploaded_file( $tmp, 'file.txt' );
	echo esc_html__( $label, 'acme-forms' );
	echo esc_html__( 'Sent', 'other-domain' );
	esc_html_e( 'Done' );
	/* translators: %d: number of messages. */
	echo esc_html( sprintf( _n( '%d message, sent', '%d messages, sent', 2, 'acme-forms' ), 2 ) );
	wp_remote_post( 'https://api.example.net/v1', array() );
	$text = <<<HTML
<p>Hello</p>
HTML;
}
