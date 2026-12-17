import { tx, txTime } from '../i18n/index.js';
// Demo catalogue for the UI preview. Prices are indicative placeholders (INR) to be
// confirmed by Imperial Biryani and managed from the CMS in phase 2.
const img = (n) => `./img/ib-${n}.webp`;

export const BRAND = {
  name: 'Imperial Biryani',
  tagline: 'Authentic Mughlai Cuisine',
  motto: 'Food for the Soul',
  // Placeholders: replace with verified details in the CMS
  city: 'Kishanganj, Bihar',
  address: 'Main Road, Kishanganj, Bihar (address to be confirmed)',
  phone: '+91 00000 00000',
  whatsapp: '+91 00000 00000',
  hours: '11:00 AM to 11:30 PM, all days',
  fssai: 'FSSAI Lic. No. to be added',
  gstRate: 0.05,
  deliveryFee: 40,
  freeDeliveryAbove: 499,
  packaging: 20,
};

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'biryani', label: 'Biryani & Mandi' },
  { id: 'tandoor', label: 'Tandoor & Kebabs' },
  { id: 'curry', label: 'Mughlai Curries' },
  { id: 'veg', label: 'Vegetarian' },
  { id: 'bread', label: 'Breads' },
  { id: 'chinese', label: 'Chinese & Rolls' },
  { id: 'sweet', label: 'Desserts & Drinks' },
];

// portions: [label, price]
const D = (id, cat, name, desc, image, portions, opts = {}) => ({
  id,
  cat,
  name,
  desc,
  image: image ? img(image) : null,
  portions,
  veg: false,
  spice: 2,
  tags: [],
  rating: null,
  ...opts,
});

export const MENU = [
  D(
    'mandi-chicken',
    'biryani',
    'Royal Chicken Mandi Platter',
    'Whole charcoal-smoked chicken on saffron mandi rice with cashews, raisins, carrot petals, house red and green chutneys. Made for sharing.',
    'mandi-chicken-mandi-platter',
    [
      ['Half (serves 2)', 649],
      ['Full (serves 4)', 1199],
    ],
    { tags: ['Signature', 'Sharing'], spice: 1, serves: '2-4', time: 35 },
  ),
  D(
    'imperial-special',
    'biryani',
    'Imperial Special Kebab Biryani',
    'Our crown jewel: dum biryani layered with malai tikka, seekh kebab, tandoori leg and egg. Served with raita and salan.',
    'biryani-imperial-special-kebab-biryani',
    [
      ['Single', 349],
      ['Family (3)', 949],
    ],
    { tags: ['Signature', 'Chef’s Pick'], spice: 2, time: 25 },
  ),
  D(
    'chicken-dum',
    'biryani',
    'Chicken Dum Biryani',
    'Long-grain basmati, slow-sealed on dum with tender chicken, golden birista and a boiled egg.',
    'biryani-chicken-dum-biryani-egg',
    [
      ['Half', 149],
      ['Full', 229],
      ['Family (3)', 629],
    ],
    { tags: ['Bestseller'], spice: 2, time: 20 },
  ),
  D(
    'hyderabadi-chicken',
    'biryani',
    'Hyderabadi Chicken Biryani',
    'Kacchi-style leg-piece biryani with fresh mint, green chilli and a sharper spice lift.',
    'biryani-hyderabadi-chicken-biryani',
    [
      ['Single', 249],
      ['Family (3)', 689],
    ],
    { spice: 3, time: 22 },
  ),
  D(
    'mutton-dum',
    'biryani',
    'Mutton Dum Biryani',
    'Tender bone-in mutton, aged basmati, kewra and saffron, finished with birista and egg.',
    'biryani-mutton-dum-biryani',
    [
      ['Single', 329],
      ['Family (3)', 899],
    ],
    { tags: ['Bestseller'], spice: 2, time: 25 },
  ),
  D(
    'mutton-nalli',
    'biryani',
    'Mutton Nalli Biryani',
    'Marrow-rich nalli bone cooked into the rice for a deeper, royal flavour.',
    'biryani-mutton-nalli-biryani',
    [['Single', 399]],
    { tags: ['Chef’s Pick'], spice: 2, time: 28 },
  ),
  D(
    'mutton-seekh-biryani',
    'biryani',
    'Mutton Seekh Kebab Biryani',
    'Dum biryani crowned with smoky mutton seekh kebabs and egg.',
    'biryani-mutton-seekh-kebab-biryani',
    [['Single', 379]],
    { spice: 2, time: 25 },
  ),

  D(
    'mixed-grill',
    'tandoor',
    'Imperial Mixed Grill Platter',
    'Seekh, malai tikka, chicken tikka, tandoori leg and mutton chops on one royal platter.',
    'tandoor-imperial-mixed-grill-platter',
    [['Platter (serves 3)', 999]],
    { tags: ['Signature', 'Sharing'], spice: 2, time: 30 },
  ),
  D(
    'tandoori-chicken',
    'tandoor',
    'Tandoori Chicken',
    'Clay-oven chicken in a two-day yoghurt and Kashmiri chilli marinade.',
    'tandoor-tandoori-chicken-full',
    [
      ['Half', 249],
      ['Full', 449],
    ],
    { tags: ['Bestseller'], spice: 2, time: 25 },
  ),
  D(
    'afghani-chicken',
    'tandoor',
    'Afghani Chicken',
    'Cream, cashew and black pepper marinade, charred then glazed in malai.',
    'tandoor-afghani-chicken',
    [
      ['Half', 279],
      ['Full', 499],
    ],
    { spice: 1, time: 25 },
  ),
  D(
    'chicken-tikka',
    'tandoor',
    'Chicken Tikka',
    'Boneless chicken, mustard oil and spice rub, smoked over coal.',
    'tandoor-chicken-tikka',
    [['8 pcs', 299]],
    { spice: 3, time: 18 },
  ),
  D(
    'cheese-tikka',
    'tandoor',
    'Cheese Chicken Tikka',
    'Saffron-tinted tikka finished with melting cheese.',
    'tandoor-cheese-chicken-tikka',
    [['8 pcs', 349]],
    { spice: 1, time: 18 },
  ),
  D(
    'malai-tikka',
    'tandoor',
    'Chicken Malai Tikka',
    'Silky cream-and-cheese marinade, cardamom and white pepper.',
    'tandoor-chicken-malai-tikka',
    [['8 pcs', 329]],
    { tags: ['Mild'], spice: 1, time: 18 },
  ),
  D(
    'garlic-tikka',
    'tandoor',
    'Lahsuni Chicken Tikka',
    'Roasted garlic, coriander and green chilli, kissed by the tandoor.',
    'tandoor-garlic-chicken-tikka',
    [['8 pcs', 319]],
    { spice: 2, time: 18 },
  ),
  D(
    'reshmi-kebab',
    'tandoor',
    'Chicken Reshmi Kebab',
    'Velvet-soft chicken with herbs and hung curd.',
    'tandoor-chicken-reshmi-kebab',
    [['8 pcs', 319]],
    { spice: 1, time: 18 },
  ),
  D(
    'mutton-chops',
    'tandoor',
    'Tandoori Mutton Chops',
    'French-cut chops, raw papaya tenderised, smoked to the bone.',
    'tandoor-mutton-chops',
    [['4 pcs', 499]],
    { tags: ['Chef’s Pick'], spice: 2, time: 28 },
  ),
  D(
    'mutton-seekh',
    'tandoor',
    'Mutton Seekh Kebab',
    'Hand-minced mutton with ginger, mint and roasted spices on skewers.',
    'tandoor-mutton-seekh-kebab',
    [['4 pcs', 379]],
    { spice: 2, time: 20 },
  ),
  D(
    'paneer-tikka',
    'tandoor',
    'Paneer Tikka',
    'Fresh paneer, capsicum and onion in tandoori masala.',
    'veg-paneer-tikka',
    [['8 pcs', 279]],
    { veg: true, spice: 2, time: 15 },
  ),

  D(
    'butter-chicken',
    'curry',
    'Butter Chicken',
    'Tandoori chicken in a velvety tomato, butter and cream makhani.',
    'curry-butter-chicken',
    [
      ['Half', 199],
      ['Full', 329],
    ],
    { tags: ['Bestseller'], spice: 1, time: 20 },
  ),
  D(
    'nalli-nihari',
    'curry',
    'Mutton Nalli Nihari',
    'Overnight slow-cooked shank in a rich, bone-marrow gravy with ginger juliennes.',
    'curry-mutton-nalli-nihari',
    [['Single', 429]],
    { tags: ['Chef’s Pick'], spice: 2, time: 20 },
  ),
  D(
    'mutton-paya',
    'curry',
    'Mutton Paya',
    'Slow-simmered trotters in a spiced, lemony shorba. A winter-morning classic.',
    'curry-mutton-paya',
    [['Single', 349]],
    { spice: 3, time: 15 },
  ),
  D(
    'mutton-korma',
    'curry',
    'Mutton Korma with Egg',
    'Shahi korma of fried onion, yoghurt and whole spices.',
    'curry-mutton-korma-egg',
    [
      ['Half', 239],
      ['Full', 379],
    ],
    { spice: 2, time: 20 },
  ),
  D(
    'mutton-bhuna',
    'curry',
    'Mutton Bhuna Masala',
    'Patiently roasted masala clinging to tender mutton.',
    'curry-mutton-bhuna-masala',
    [
      ['Half', 249],
      ['Full', 389],
    ],
    { spice: 3, time: 22 },
  ),
  D(
    'kadai-chicken',
    'curry',
    'Kadai Chicken',
    'Wok-tossed with whole red chillies, coriander seed and ginger.',
    'curry-kadai-chicken',
    [
      ['Half', 189],
      ['Full', 309],
    ],
    { spice: 3, time: 18 },
  ),
  D(
    'chicken-handi',
    'curry',
    'Chicken Handi',
    'Earthen-pot gravy with green chillies and fresh coriander.',
    'curry-chicken-handi',
    [
      ['Half', 199],
      ['Full', 319],
    ],
    { spice: 2, time: 18 },
  ),
  D(
    'methi-chicken',
    'curry',
    'Methi Chicken Masala',
    'Fenugreek-scented masala with a swirl of cream.',
    'curry-methi-chicken-masala',
    [
      ['Half', 189],
      ['Full', 299],
    ],
    { spice: 2, time: 18 },
  ),
  D(
    'hariyali-malai',
    'curry',
    'Chicken Hariyali Malai',
    'Mint, coriander and cream in a gentle green gravy.',
    'curry-chicken-hariyali-malai',
    [
      ['Half', 199],
      ['Full', 319],
    ],
    { spice: 1, time: 18 },
  ),
  D(
    'shahi-korma',
    'curry',
    'Chicken Shahi Korma',
    'Cashew, saffron and cream, the Mughal court way.',
    'curry-chicken-shahi-korma',
    [
      ['Half', 209],
      ['Full', 329],
    ],
    { spice: 1, time: 18 },
  ),
  D(
    'badami-korma',
    'curry',
    'Murgh Badami Korma',
    'Almond-rich korma finished with toasted flakes.',
    'curry-murgh-badami-korma',
    [
      ['Half', 219],
      ['Full', 339],
    ],
    { spice: 1, time: 18 },
  ),

  D(
    'paneer-butter',
    'veg',
    'Paneer Butter Masala',
    'Soft paneer in a buttery tomato makhani.',
    'veg-paneer-butter-masala',
    [
      ['Half', 169],
      ['Full', 269],
    ],
    { veg: true, tags: ['Bestseller'], spice: 1, time: 15 },
  ),
  D(
    'shahi-paneer',
    'veg',
    'Shahi Paneer',
    'Royal cashew and cream gravy with cardamom.',
    'veg-shahi-paneer',
    [
      ['Half', 179],
      ['Full', 279],
    ],
    { veg: true, spice: 1, time: 15 },
  ),
  D(
    'matar-paneer',
    'veg',
    'Matar Paneer',
    'Home-style paneer and green peas curry.',
    'veg-matar-paneer',
    [
      ['Half', 149],
      ['Full', 239],
    ],
    { veg: true, spice: 2, time: 15 },
  ),

  D(
    'bread-basket',
    'bread',
    'Imperial Bread Basket',
    'Butter naan, garlic naan and laccha paratha, fresh from the tandoor.',
    'bread-assorted-naan-basket',
    [['Basket (4 pcs)', 199]],
    { veg: true, spice: 0, time: 10 },
  ),
  D(
    'butter-naan',
    'bread',
    'Butter Naan',
    'Pillowy tandoor naan brushed with butter.',
    'bread-butter-naan',
    [['1 pc', 49]],
    { veg: true, spice: 0, time: 8 },
  ),
  D(
    'garlic-naan',
    'bread',
    'Garlic Naan',
    'Roasted garlic and coriander, blistered in the tandoor.',
    'bread-garlic-naan',
    [['1 pc', 69]],
    { veg: true, spice: 0, time: 8 },
  ),
  D(
    'plain-naan',
    'bread',
    'Plain Naan',
    'Soft, puffed tandoor naan, perfect for mopping up gravy.',
    'bread-plain-naan',
    [['1 pc', 39]],
    { veg: true, spice: 0, time: 8 },
  ),
  D(
    'laccha-paratha',
    'bread',
    'Laccha Paratha',
    'Flaky, layered whole-wheat paratha from the tandoor.',
    'bread-laccha-paratha',
    [['1 pc', 59]],
    { veg: true, spice: 0, time: 8 },
  ),

  D(
    'chicken-roll',
    'chinese',
    'Chicken Tikka Roll',
    'Flaky paratha, chicken tikka, onion and mint mayo.',
    null,
    [['1 roll', 129]],
    { spice: 2, time: 10, image: './img/ib-chinese-chicken-tikka-roll.svg', illustrated: true },
  ),
  D(
    'chilli-chicken',
    'chinese',
    'Chilli Chicken (Dry)',
    'Indo-Chinese classic with capsicum and spring onion.',
    null,
    [
      ['Half', 179],
      ['Full', 289],
    ],
    { spice: 3, time: 15, image: './img/ib-chinese-chilli-chicken.svg', illustrated: true },
  ),
  D(
    'veg-noodles',
    'chinese',
    'Veg Hakka Noodles',
    'Wok-tossed noodles with crunchy vegetables.',
    null,
    [['Single', 159]],
    { veg: true, spice: 1, time: 12, image: './img/ib-chinese-veg-hakka-noodles.svg', illustrated: true },
  ),

  D(
    'fruit-icecream',
    'sweet',
    'Fruit Salad with Ice Cream',
    'Chilled fruit cocktail under vanilla ice cream and a cherry.',
    'dessert-fruit-salad-ice-cream',
    [['Single', 129]],
    { veg: true, spice: 0, time: 5 },
  ),
  D(
    'virgin-mojito',
    'sweet',
    'Virgin Mojito',
    'Lemon, fresh mint and soda over crushed ice.',
    'beverage-virgin-mojito',
    [['Glass', 119]],
    { veg: true, spice: 0, time: 5 },
  ),
];

export const ADDONS = [
  { id: 'raita', name: 'Extra Raita', price: 30, veg: true },
  { id: 'salan', name: 'Mirchi Salan', price: 40, veg: true },
  { id: 'egg', name: 'Extra Boiled Egg', price: 20, veg: false },
  { id: 'leg', name: 'Extra Leg Piece', price: 90, veg: false },
];

export const COUPONS = {
  IMPERIAL10: { label: '10% off on orders above ₹399', type: 'pct', value: 10, min: 399 },
  FEAST150: { label: '₹150 off on orders above ₹1,199', type: 'flat', value: 150, min: 1199 },
  FIRSTDUM: { label: 'Free Chicken Dum Biryani (Half) above ₹699', type: 'flat', value: 149, min: 699 },
};

export const OFFERS = [
  { code: 'IMPERIAL10', title: '10% off', sub: 'on orders above ₹399' },
  { code: 'FEAST150', title: '₹150 off', sub: 'on family feasts above ₹1,199' },
  { code: 'FIRSTDUM', title: 'Free half biryani', sub: 'on your first order above ₹699' },
];

// Stage labels differ by fulfilment mode; index 0-4 maps to the same kitchen timeline.
export const ORDER_FLOWS = {
  delivery: ['Order placed', 'Confirmed by kitchen', 'On the dum', 'Out for delivery', 'Delivered'],
  takeaway: ['Order placed', 'Confirmed by kitchen', 'On the dum', 'Ready for pickup', 'Picked up'],
  dinein: ['Order placed', 'Confirmed by kitchen', 'On the dum', 'Table being set', 'Served at your table'],
};
export const ORDER_STAGES = [
  { key: 'placed', label: 'Order placed' },
  { key: 'confirmed', label: 'Confirmed by kitchen' },
  { key: 'dum', label: 'On the dum' },
  { key: 'out', label: 'Out for delivery' },
  { key: 'delivered', label: 'Delivered' },
];

export const FLOORS = [
  {
    id: 'cafe',
    name: 'Imperial Cafe',
    floor: 'Top floor',
    desc: 'Open-air rooftop for mocktails, shakes, chai and light bites as the evening lights come on.',
    icon: 'Coffee',
  },
  {
    id: 'banquet',
    name: 'Imperial Banquet',
    floor: 'Banquet floor',
    desc: 'A dedicated floor for weddings, walimas, engagements and corporate dinners, with custom Mughlai menus and décor.',
    icon: 'Users',
  },
  {
    id: 'dining',
    name: 'Family Dining',
    floor: 'Dining floors',
    desc: 'Glass-fronted dining floors serving Mughlai, Indian, Tandoor, Mandi, Chinese and Rolls for family tables of any size.',
    icon: 'Utensils',
  },
];

export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

export const ANNOUNCEMENTS = [
  'Free delivery on orders above ₹499',
  'New here? Use FIRSTDUM for a free half biryani above ₹699',
  'Banquet dates for the wedding season are now open',
  'Rooftop Cafe now serving evenings',
];

export const UPSELL = ['bread-basket', 'garlic-naan', 'virgin-mojito', 'fruit-icecream', 'laccha-paratha'];

export const FAQ = [
  [
    'Where do you deliver?',
    'We deliver across the city within roughly a 7 km radius of the restaurant. Enter your address at checkout and we will confirm availability. (Radius to be confirmed by the restaurant.)',
  ],
  [
    'How long does delivery take?',
    'Most orders arrive in 35 to 50 minutes. Biryani is sealed on dum, so we prepare in batches to keep every handi fresh. You can follow your order live on the tracking page.',
  ],
  [
    'Which payment methods do you accept?',
    'UPI (Google Pay, PhonePe, Paytm, BHIM or any UPI ID), credit and debit cards, net banking, wallets and cash on delivery. Online payments are processed by a PCI-DSS compliant gateway; we never store card details.',
  ],
  [
    'Is the vegetarian food prepared separately?',
    'Vegetarian dishes are marked with the green FSSAI symbol. Please ask our team about kitchen practices if you have strict dietary requirements. (Confirm wording with the restaurant.)',
  ],
  [
    'Can I book the banquet for a wedding or walima?',
    'Yes. Use the banquet enquiry form with your date and guest count and our events team will call you back with menus and packages.',
  ],
  [
    'Can I cancel or change my order?',
    'You can cancel free of charge until the kitchen confirms your order. Prepaid refunds return to the original payment method within 5 to 7 working days.',
  ],
];

// Live trading hours (local time). Placeholder until confirmed; managed from the admin console.
export const HOURS = { open: [11, 0], close: [23, 30] };
// Operational switches set from the admin console (pause online orders).
export const OPS = { paused: false, note: '', manualFlow: false };
const hm = (h, m) => txTime(new Date(2000, 0, 1, h, m).getTime());
export function openStatus(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  const o = HOURS.open[0] * 60 + HOURS.open[1],
    c = HOURS.close[0] * 60 + HOURS.close[1];
  const open = m >= o && m < c;
  const closingSoon = open && c - m <= 45;
  // label is read at render time so it follows the current language
  return {
    open: open && !OPS.paused,
    paused: OPS.paused,
    closingSoon: closingSoon && !OPS.paused,
    get label() {
      if (OPS.paused) return tx('Online ordering is paused right now');
      if (open)
        return closingSoon
          ? tx('Closing soon · last orders {0}', hm(...HOURS.close))
          : tx('Open now · until {0}', hm(...HOURS.close));
      return tx('Closed now · opens {0}, pre-order for later', hm(...HOURS.open));
    },
  };
}
// Delivery serviceability by pincode prefix (placeholder 8551xx for Kishanganj); managed from the admin console.
export const AREA = { pins: ['8551'] };
export const serviceable = (pin) => /^\d{6}$/.test(pin) && AREA.pins.some((p) => pin.startsWith(p));
export const LIMITS = { minOrder: 199 };
// Crown Club rules; managed from the admin console.
export const LOYALTY = { earnPct: 5, redeemCapPct: 20, welcome: 50 };
export const RITUAL = [
  [
    '01',
    'Overnight marinade',
    'Meat rests in yoghurt, ginger-garlic and a house blend of whole spices so the flavour reaches the bone.',
    './img/ib-tandoor-chicken-tikka.webp',
  ],
  [
    '02',
    'Aged basmati',
    'Long-grain rice is par-boiled with whole spices and kept just short of done, ready to finish on dum.',
    './img/ib-biryani-chicken-dum-biryani-egg.webp',
  ],
  [
    '03',
    'Layered and sealed',
    'Meat, rice, saffron milk, birista and ghee are layered, then the handi is sealed so no aroma escapes.',
    './img/ib-biryani-mutton-nalli-biryani.webp',
  ],
  [
    '04',
    'Slow dum',
    'Gentle heat from above and below lets rice and meat steam together until every grain is perfumed.',
    './img/ib-biryani-imperial-special-kebab-biryani.webp',
  ],
];
