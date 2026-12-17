// OpenAPI 3.1 description generated from the shared Zod contracts.
import { z } from 'zod';
import * as C from '@ros/contracts';

type Auth = 'public' | 'guest' | 'customer' | 'staff';
type Op = [method: string, path: string, summary: string, tag: string, auth: Auth, body?: z.ZodType];

const OPS: Op[] = [
  ['get', '/api/health', 'Health check', 'System', 'public'],
  ['get', '/api/health/ready', 'Readiness: database, restaurant and published menu', 'System', 'public'],
  [
    'get',
    '/api/v1/catalog',
    'Published menu, offers and settings (ETag). ?preview=1 returns the draft for staff',
    'Catalogue',
    'public',
  ],
  ['get', '/api/v1/availability', 'Pause state, sold-out flags and stock left today', 'Catalogue', 'public'],
  ['post', '/api/v1/coupons/check', 'Check a coupon against a subtotal', 'Orders', 'public', C.CouponCheckInput],
  [
    'post',
    '/api/v1/orders',
    'Place an order. Server prices it; send Idempotency-Key',
    'Orders',
    'guest',
    C.PlaceOrderInput,
  ],
  ['get', '/api/v1/orders/{id}', 'Order status (owner, staff, or ?t=track token)', 'Orders', 'guest'],
  [
    'post',
    '/api/v1/orders/{id}/payment/confirm',
    'Confirm a gateway payment (signature verified)',
    'Payments',
    'guest',
    C.ConfirmPaymentInput,
  ],
  ['post', '/api/v1/orders/{id}/cancel', 'Cancel before the kitchen confirms', 'Orders', 'guest'],
  ['post', '/api/v1/orders/{id}/rating', 'Rate a completed order', 'Orders', 'guest', C.RateOrderInput],
  ['post', '/api/v1/webhooks/razorpay', 'Razorpay webhook (X-Razorpay-Signature)', 'Payments', 'public'],
  ['post', '/api/v1/auth/otp/request', 'Send a sign-in code by SMS', 'Guest auth', 'public', C.OtpRequestInput],
  [
    'post',
    '/api/v1/auth/otp/verify',
    'Verify the code; returns a session or a registration ticket',
    'Guest auth',
    'public',
    C.OtpVerifyInput,
  ],
  ['post', '/api/v1/auth/register', 'Finish registration with a name', 'Guest auth', 'public', C.RegisterInput],
  ['post', '/api/v1/auth/refresh', 'New access token from the refresh cookie', 'Guest auth', 'public'],
  ['post', '/api/v1/auth/logout', 'End the session', 'Guest auth', 'public'],
  ['get', '/api/v1/me', 'Profile, addresses, bookings, favourites', 'Account', 'customer'],
  ['patch', '/api/v1/me', 'Update profile, addresses, favourites', 'Account', 'customer', C.UpdateMeInput],
  ['get', '/api/v1/me/orders', 'My orders', 'Account', 'customer'],
  ['get', '/api/v1/me/points', 'Crown Points history', 'Account', 'customer'],
  ['get', '/api/v1/me/export', 'Download my data (DPDP right of access)', 'Account', 'customer'],
  ['delete', '/api/v1/me', 'Delete my account (DPDP right to erasure)', 'Account', 'customer'],
  ['post', '/api/v1/me/tickets', 'Raise a support ticket', 'Account', 'customer', C.TicketInput],
  ['post', '/api/v1/bookings', 'Table booking or banquet enquiry', 'Bookings', 'guest', C.CreateBookingInput],
  ['get', '/api/v1/realtime', 'WebSocket: topics public, staff, order:<id>, customer:<id>', 'Realtime', 'guest'],
  ['get', '/api/v1/admin/auth/directory', 'Staff profiles for the sign-in picker', 'Staff auth', 'public'],
  [
    'post',
    '/api/v1/admin/auth/login',
    'Staff PIN sign-in (may require two-step)',
    'Staff auth',
    'public',
    C.StaffLoginInput,
  ],
  ['post', '/api/v1/admin/auth/2fa', 'Two-step verification code', 'Staff auth', 'public', C.StaffTwoFactorInput],
  ['post', '/api/v1/admin/auth/refresh', 'New staff access token', 'Staff auth', 'public'],
  ['post', '/api/v1/admin/auth/logout', 'Staff sign-out', 'Staff auth', 'public'],
  ['get', '/api/v1/admin/console/bootstrap', 'Everything the console needs, filtered by role', 'Admin', 'staff'],
  ['get', '/api/v1/admin/catalog/draft', 'Current draft and ETag', 'Content', 'staff'],
  [
    'put',
    '/api/v1/admin/catalog/draft',
    'Replace the draft (optimistic concurrency with baseEtag)',
    'Content',
    'staff',
    C.SaveDraftInput,
  ],
  ['post', '/api/v1/admin/catalog/publish', 'Publish the draft as a new version', 'Content', 'staff', C.PublishInput],
  ['post', '/api/v1/admin/catalog/discard', 'Reset the draft to the live version', 'Content', 'staff'],
  ['get', '/api/v1/admin/catalog/versions', 'Version history', 'Content', 'staff'],
  ['post', '/api/v1/admin/catalog/rollback', 'Make an old version live again', 'Content', 'staff', C.RollbackInput],
  ['get', '/api/v1/admin/operations/ops', 'Operational state and stock', 'Operations', 'staff'],
  [
    'patch',
    '/api/v1/admin/operations/ops',
    'Pause ordering, kitchen control, sold-out switches',
    'Operations',
    'staff',
    C.OpsPatch,
  ],
  [
    'put',
    '/api/v1/admin/operations/stock',
    "Today's opening stock, alert level and wastage",
    'Operations',
    'staff',
    C.StockInput,
  ],
  ['get', '/api/v1/admin/orders', 'Orders for the last N days', 'Kitchen and desk', 'staff'],
  ['post', '/api/v1/admin/orders/{id}/advance', 'Accept or move to the next stage', 'Kitchen and desk', 'staff'],
  [
    'post',
    '/api/v1/admin/orders/{id}/reject',
    'Reject a new order (refunds if paid)',
    'Kitchen and desk',
    'staff',
    C.RejectInput,
  ],
  [
    'post',
    '/api/v1/admin/orders/{id}/cancel',
    'Cancel an order (refunds if paid)',
    'Kitchen and desk',
    'staff',
    C.RejectInput,
  ],
  ['post', '/api/v1/admin/orders/{id}/rider', 'Assign a rider', 'Kitchen and desk', 'staff', C.RiderInput],
  [
    'post',
    '/api/v1/admin/orders/{id}/refund',
    'Refund all or part of an order',
    'Kitchen and desk',
    'staff',
    C.RefundInput,
  ],
  ['post', '/api/v1/admin/orders/test', 'Create a marked test order', 'Kitchen and desk', 'staff'],
  ['get', '/api/v1/admin/customers', 'Guests with bookings and points history', 'Guests', 'staff'],
  ['patch', '/api/v1/admin/customers/{id}', 'Hold or release, staff note', 'Guests', 'staff', C.CustomerPatch],
  ['post', '/api/v1/admin/customers/{id}/points', 'Adjust Crown Points', 'Guests', 'staff', C.PointsAdjustInput],
  ['get', '/api/v1/admin/campaigns', 'Campaign history', 'Guests', 'staff'],
  ['post', '/api/v1/admin/campaigns', 'Queue a campaign to a segment', 'Guests', 'staff', C.CampaignInput],
  ['get', '/api/v1/admin/bookings', 'All bookings', 'Bookings', 'staff'],
  ['post', '/api/v1/admin/bookings', 'Add a phone booking', 'Bookings', 'staff', C.StaffBookingInput],
  ['patch', '/api/v1/admin/bookings/{id}', 'Status, quote, advance, note', 'Bookings', 'staff', C.BookingPatch],
  ['get', '/api/v1/admin/reports/summary', 'Sales summary for from..to (YYYY-MM-DD)', 'Reports', 'staff'],
  ['get', '/api/v1/admin/reports/export/{kind}', 'CSV export: orders, items or gst', 'Reports', 'staff'],
  ['get', '/api/v1/admin/staff', 'Team', 'Staff', 'staff'],
  [
    'post',
    '/api/v1/admin/staff',
    'Add a person (returns TOTP enrolment if two-step is on)',
    'Staff',
    'staff',
    C.UpsertStaffInput,
  ],
  ['patch', '/api/v1/admin/staff/{id}', 'Edit, reset PIN, two-step', 'Staff', 'staff', C.UpsertStaffInput],
  ['get', '/api/v1/admin/staff/audit', 'Audit trail', 'Staff', 'staff'],
  ['post', '/api/v1/admin/media', 'Upload a dish photograph (raw body, image content type)', 'Content', 'staff'],
];

let cached: unknown = null;
export function openapi() {
  if (cached) return cached;
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, summary, tag, auth, body] of OPS) {
    paths[path] ??= {};
    paths[path]![method] = {
      summary,
      tags: [tag],
      ...(auth === 'customer' || auth === 'staff' ? { security: [{ bearer: [] }] } : {}),
      ...(body
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': { schema: z.toJSONSchema(body, { io: 'input', unrepresentable: 'any' }) },
              },
            },
          }
        : {}),
      responses: {
        '200': { description: 'OK' },
        '4XX': { description: 'Error', content: { 'application/json': { schema: z.toJSONSchema(C.ApiError) } } },
      },
    };
  }
  cached = {
    openapi: '3.1.0',
    info: {
      title: 'RestaurantOS API',
      version: '1.0.0',
      description: 'Ordering, operations and admin API. First tenant: Imperial Biryani.',
    },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
  return cached;
}
