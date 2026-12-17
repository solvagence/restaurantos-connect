// DRAFT policy templates for the preview. Every placeholder in [brackets] must be completed,
// and the full text reviewed by Imperial Biryani's legal counsel before launch.
export const MERCHANT = {
  legalName: '[Registered legal entity name of Imperial Biryani]',
  address: '[Registered address], Kishanganj, Bihar [PIN]',
  gstin: '[GSTIN to be added]',
  fssai: '[FSSAI licence number to be added]',
  email: '[support email]',
  phone: '+91 00000 00000',
  grievance: {
    name: '[Grievance Officer name]',
    designation: '[Designation]',
    email: '[grievance email]',
    phone: '+91 00000 00000',
    hours: 'Monday to Saturday, 10:00 AM to 6:00 PM',
  },
  updated: '23 November 2026',
};

export const LEGAL = [
  {
    id: 'terms',
    title: 'Terms of use',
    body: [
      [
        'Who we are',
        `This website is operated by ${MERCHANT.legalName}, ${MERCHANT.address} (“Imperial Biryani”, “we”). By placing an order or booking you agree to these terms.`,
      ],
      [
        'Orders and prices',
        'Menu prices are listed in Indian Rupees. GST at 5% and packaging are shown separately before you pay. Dish images are representative; portions and garnish may vary slightly.',
      ],
      [
        'Payments',
        'Online payments are processed by a PCI-DSS compliant payment gateway. We never see or store your full card details. Cash on delivery is available where shown.',
      ],
      [
        'Accounts and Crown Points',
        'You sign in with your mobile number and a one-time password. Crown Points have no cash value, cannot be transferred and may be changed or withdrawn with notice.',
      ],
      [
        'Liability',
        'Nothing in these terms limits your rights under the Consumer Protection Act, 2019 or the Consumer Protection (E-Commerce) Rules, 2020.',
      ],
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy policy',
    body: [
      [
        'What we collect',
        'Your name, mobile number, delivery address, order history, bookings and the preferences you set. We do not collect payment card numbers.',
      ],
      [
        'Why we use it',
        'To prepare and deliver your orders, confirm bookings, send the updates you choose, run Crown Points and improve our service. We do not sell your personal data.',
      ],
      [
        'Your consent and rights',
        'Under the Digital Personal Data Protection Act, 2023 you may access, correct or erase your data and withdraw consent at any time from My account, Preferences, or by writing to our Grievance Officer.',
      ],
      [
        'Storage and sharing',
        'Data is stored on servers in India. We share only what is needed with our payment gateway, SMS / WhatsApp provider and delivery partner to complete your order.',
      ],
      [
        'Retention',
        'Order and tax records are kept for the period required by GST law. Marketing preferences and account data are deleted when you close your account, unless the law requires otherwise.',
      ],
    ],
  },
  {
    id: 'refunds',
    title: 'Refund & cancellation',
    body: [
      [
        'Cancelling an order',
        'You can cancel free of charge from the tracking screen or My account until the kitchen confirms your order. After that, food is being prepared and cancellation may not be possible.',
      ],
      [
        'Refunds',
        'Approved refunds for prepaid orders are returned to the original payment method within 5 to 7 working days. Cash orders are refunded by UPI or bank transfer.',
      ],
      [
        'Wrong or missing items',
        'Tell us within 2 hours of delivery through the Imperial Assistant, WhatsApp or the Grievance Officer, with your order ID. We will replace the item or refund it.',
      ],
      [
        'Bookings',
        'Table bookings can be cancelled at any time. Banquet advance and cancellation terms are set out in your event agreement.',
      ],
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery policy',
    body: [
      [
        'Where we deliver',
        'We deliver to serviceable pincodes shown at checkout. If your pincode is outside our area, choose Takeaway.',
      ],
      [
        'Timing',
        'Estimated times are shown at checkout and on the tracking screen. Biryani is cooked on dum in batches, so busy hours may add a few minutes.',
      ],
      [
        'Charges',
        'Delivery is free above the threshold shown in your cart; otherwise a delivery fee is shown before payment. Rider tips go entirely to the rider.',
      ],
    ],
  },
  {
    id: 'grievance',
    title: 'Grievance Officer',
    body: [
      [
        'Contact',
        `${MERCHANT.grievance.name}, ${MERCHANT.grievance.designation}. Email: ${MERCHANT.grievance.email}. Phone: ${MERCHANT.grievance.phone}. ${MERCHANT.grievance.hours}.`,
      ],
      [
        'How we handle complaints',
        'We acknowledge every complaint within 48 hours and aim to resolve it within one month, as required by the Consumer Protection (E-Commerce) Rules, 2020.',
      ],
      [
        'Data protection requests',
        'Requests to access, correct or erase your personal data under the DPDP Act, 2023 can be sent to the same contact.',
      ],
    ],
  },
  {
    id: 'accessibility',
    title: 'Accessibility',
    body: [
      [
        'Our commitment',
        'We aim to meet WCAG 2.2 Level AA. The site works with a keyboard, screen readers and browser zoom up to 200%, respects reduced-motion settings and supports English, Hindi, Bangla and Urdu (right-to-left).',
      ],
      [
        'Features',
        'Skip-to-menu link, visible focus, labelled controls, text alternatives for images, veg / non-veg marks announced by screen readers, and pausable announcements.',
      ],
      [
        'Feedback',
        'If anything is hard to use, tell us through the Imperial Assistant or the Grievance Officer and we will help you complete your order by phone.',
      ],
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies & storage',
    body: [
      [
        'What we store',
        'This site uses essential browser storage only: your cart, language, favourites and sign-in. We do not use advertising or tracking cookies.',
      ],
      [
        'Your choice',
        'You can clear this storage at any time from your browser settings. Signing out removes your session from this device.',
      ],
    ],
  },
];
