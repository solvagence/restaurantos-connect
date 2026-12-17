// Guest-facing wording for API errors, in the selected language. Unknown codes fall back to the
// API's English message.
import { mark, tx } from '../../i18n/index.js';

const MESSAGES = {
  otp_wrong: mark('That code doesn’t match.'),
  otp_expired: mark('That code has expired. Request a new one.'),
  ticket_expired: mark('Please verify your number again.'),
  rate_limited: mark('Too many attempts. Please wait and try again.'),
  ordering_paused: mark('Online ordering is paused right now'),
  closed: mark('We are closed now. Choose a later slot to pre-order.'),
  sold_out: mark('Some items just sold out. Please review your cart.'),
  insufficient_stock: mark('Some items just sold out. Please review your cart.'),
  not_yet_available: mark('Some items are not available at this time. Please review your cart.'),
  dish_unavailable: mark('Some items are no longer on the menu. Please review your cart.'),
  not_serviceable: mark('Sorry, we don’t deliver to this pincode yet.'),
  min_order: mark('Your order is below the minimum order value.'),
  price_changed: mark('Prices or offers changed. Please review your order.'),
  forbidden: mark('This account is on hold. Please call the restaurant to order.'),
  payment_unavailable: mark('Payment could not be started. Please try again or choose cash.'),
  payment_unverified: mark('We could not verify the payment. If money was deducted it will be refunded automatically.'),
  too_late: mark('The kitchen has confirmed this order. Please call the restaurant.'),
  past_date: mark('Choose today or a later date'),
  validation_failed: mark('Please check the details and try again.'),
  not_configured: mark('The service is not available right now. Please try again shortly.'),
  too_large: mark('Please check the details and try again.'),
};
export const friendly = (e) =>
  e && MESSAGES[e.code] ? tx(MESSAGES[e.code]) : e?.message || tx('Something went wrong. Please try again.');
