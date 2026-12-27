<?php
/**
 * Renders the form. A comment that mentions curl_init() or <?= is not a problem.
 *
 * @package AcmeForms
 */

/**
 * Main plugin class.
 */
class Acme_Forms {

	/**
	 * Returns the form markup.
	 *
	 * @return string
	 */
	public static function render() {
		return '<form method="post"><label>' . esc_html__( 'Your message (up to 500 characters)', 'acme-forms' ) . '<textarea name="acme_forms_message"></textarea></label></form>';
	}
}
