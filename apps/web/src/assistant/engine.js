import { english, localeTag, mark, tx } from '../i18n/index.js';
import { normaliseInput } from '../i18n/input.js';
// Imperial Assistant: on-device conversational engine for the UI preview.
// Phase 2 swaps this for an LLM agent with the same tool contract:
//   search_menu, dish_info, add_to_cart, remove_from_cart, apply_coupon, plan_meal, checkout,
//   check_delivery, track_order, cancel_order, get_invoice, create_booking, raise_ticket, handoff
// respond(text, ctx, state) -> { text, cards?, chips?, action?, plan?, state }
import { MENU, BRAND, COUPONS, inr, serviceable, LIMITS } from '../content/data.js';
import { byId, lineName } from '../lib/utils.js';

const NUM = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  ten: 10,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
};
const ALIASES = {
  'chicken-dum': ['chicken biryani', 'chicken dum', 'dum biryani', 'murgh biryani'],
  'mutton-dum': ['mutton biryani', 'mutton dum', 'gosht biryani'],
  'imperial-special': ['special biryani', 'kebab biryani', 'imperial special'],
  'hyderabadi-chicken': ['hyderabadi'],
  'mutton-nalli': ['nalli biryani'],
  'mandi-chicken': ['mandi', 'chicken mandi'],
  'tandoori-chicken': ['tandoori chicken', 'tandoori'],
  'butter-chicken': ['butter chicken', 'makhani', 'murgh makhani'],
  'nalli-nihari': ['nihari'],
  'mutton-paya': ['paya'],
  'paneer-butter': ['paneer butter', 'paneer makhani'],
  'butter-naan': ['butter naan', 'naan'],
  'plain-naan': ['plain naan', 'roti'],
  'laccha-paratha': ['laccha', 'paratha'],
  'virgin-mojito': ['mojito', 'drink'],
  'fruit-icecream': ['ice cream', 'dessert', 'sweet'],
  'mixed-grill': ['platter', 'mixed grill', 'grill'],
  'bread-basket': ['bread basket'],
  'garlic-naan': ['garlic naan'],
  'mutton-seekh': ['seekh'],
  'malai-tikka': ['malai tikka'],
  'chicken-tikka': ['chicken tikka', 'tikka'],
  'chicken-roll': ['roll', 'kathi'],
  'chilli-chicken': ['chilli chicken', 'chilly chicken'],
  'veg-noodles': ['noodles', 'hakka', 'chowmein'],
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtT = (s) => {
  const [h, m] = s.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? tx('AM') : tx('PM')}`;
};
const nice = (s) =>
  new Date(s + 'T12:00').toLocaleDateString(localeTag(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
const SPICE_WORDS = [mark('not spicy'), mark('mild'), mark('medium-spiced'), mark('spicy')];
const first = (u) => u?.name?.split(' ')[0];
const has = (t, re) => re.test(t);
const GENERIC = /^(chicken|mutton|murgh|royal|imperial|tandoori|veg)$/;
const autoAlias = (d) => {
  const w = english(d)
    .name.toLowerCase()
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/);
  const out = [];
  if (w.length >= 3 && GENERIC.test(w[0])) out.push(w.slice(1).join(' '));
  if (w.length >= 3) out.push(w.slice(0, 2).join(' '));
  return out;
};
function findDishes(t) {
  const hits = [];
  for (const d of MENU) {
    const keys = [english(d).name.toLowerCase(), d.name.toLowerCase(), ...(ALIASES[d.id] || []), ...autoAlias(d)];
    for (const k of keys) {
      const at = t.indexOf(k);
      if (at >= 0) {
        hits.push({
          d,
          len: k.length,
          at,
        });
        break;
      }
    }
  }
  hits.sort((a, b) => b.len - a.len);
  const out = [],
    used = [];
  for (const h of hits) {
    if (used.some(([s, e]) => h.at < e && h.at + h.len > s)) continue;
    used.push([h.at, h.at + h.len]);
    out.push(h);
  }
  return out.sort((a, b) => a.at - b.at);
}
function qtyBefore(t, at) {
  const pre = t
    .slice(Math.max(0, at - 18), at)
    .trim()
    .split(/\s+/)
    .filter((w) => !/^(half|full|family|single|plate|plates|x)$/.test(w))
    .pop();
  if (!pre) return 1;
  if (/^\d+$/.test(pre)) return Math.max(1, Math.min(20, parseInt(pre, 10)));
  return NUM[pre] || 1;
}
function portionFor(d, t, at) {
  const near = t.slice(Math.max(0, at - 14), at + 40);
  const idx = (re) => d.portions.findIndex(([l]) => re.test(l));
  if (/\bhalf\b/.test(near) && idx(/half/i) >= 0) return idx(/half/i);
  if (/\bfamily\b/.test(near) && idx(/family/i) >= 0) return idx(/family/i);
  if (/\bfull\b/.test(near) && idx(/full/i) >= 0) return idx(/full/i);
  return d.portions.length > 1 ? 1 : 0;
}
function parseDate(t, now) {
  const d = new Date(now);
  if (/\btoday|aaj\b/.test(t)) return iso(d);
  if (/\btomorrow|kal\b/.test(t)) {
    d.setDate(d.getDate() + 1);
    return iso(d);
  }
  if (/day after tomorrow|parso/.test(t)) {
    d.setDate(d.getDate() + 2);
    return iso(d);
  }
  const wd = DAYS.findIndex((x) => t.includes(x));
  if (wd >= 0) {
    const diff = (wd - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    return iso(d);
  }
  let m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
  if (m) {
    const x = new Date(d.getFullYear(), MONTHS.indexOf(m[2]), +m[1]);
    if (x < d) x.setFullYear(x.getFullYear() + 1);
    return iso(x);
  }
  m = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (m) {
    const x = new Date(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : d.getFullYear(), +m[2] - 1, +m[1]);
    if (!m[3] && x < d) x.setFullYear(x.getFullYear() + 1);
    return iso(x);
  }
  return null;
}
function parseTime(t) {
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (m) {
    let h = +m[1] % 12;
    if (m[3] === 'pm') h += 12;
    return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
  }
  m = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  m = t.match(/\bat (\d{1,2})\b/);
  if (m) {
    const h = +m[1];
    return `${String(h < 11 ? h + 12 : h).padStart(2, '0')}:00`;
  }
  if (/\blunch\b/.test(t)) return '13:30';
  if (/\bdinner\b/.test(t)) return '20:00';
  return null;
}
function parseGuests(t) {
  const m =
    t.match(/\b(?:for|table of|party of)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|ten)\b/) ||
    t.match(/\b(\d{1,3}|two|three|four|five|six|seven|eight|ten)\s*(?:people|persons|guests|pax|log|members|of us)\b/);
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1]];
}
function parseBudget(t) {
  const m =
    t.match(/(?:under|below|within|budget|upto|up to|₹|rs\.?|inr)\s*(\d{3,5})/) ||
    t.match(/(\d{3,5})\s*(?:rs|rupees|₹|budget)/);
  return m ? +m[1] : null;
}
const CONTAINS = (d) => {
  const s = (english(d).name + ' ' + english(d).desc).toLowerCase();
  const c = [];
  if (
    /cream|malai|paneer|butter|yoghurt|curd|cheese|ghee|korma|makhani|raita|ice cream|biryani|mandi|tikka|tandoori|afghani|naan|paratha/.test(
      s,
    )
  )
    c.push(mark('dairy'));
  if (/cashew|almond|badami|nut|shahi|korma/.test(s)) c.push(mark('nuts'));
  if (/naan|paratha|roll|noodles|bread/.test(s)) c.push(mark('gluten (wheat)'));
  if (/egg/.test(s)) c.push(mark('egg'));
  return c;
};
export const allergensOf = CONTAINS;
function planMeal(people, budget, vegOnly) {
  const pick = [];
  let left = budget || people * 450;
  const add = (id, portion, qty = 1) => {
    const d = byId[id];
    const p = d.portions[portion][1] * qty;
    if (p <= left) {
      pick.push({
        id,
        portion,
        qty,
      });
      left -= p;
      return true;
    }
    return false;
  };
  if (vegOnly) {
    add('paneer-butter', 1, Math.ceil(people / 2));
    add('bread-basket', 0, Math.ceil(people / 3));
    add('shahi-paneer', 1, Math.max(1, Math.floor(people / 3)));
    add('paneer-tikka', 0);
    add('veg-noodles', 0);
  } else if (people >= 4 && add('mandi-chicken', 1)) {
    if (people > 4) add('chicken-dum', 1, people - 4);
    if (!add('chicken-tikka', 0)) add('malai-tikka', 0);
  } else {
    const fam = Math.floor(people / 3),
      single = people % 3;
    for (let i = 0; i < fam; i++) {
      if (!add('chicken-dum', 2)) add('chicken-dum', 1, 3);
    }
    if (single) add('chicken-dum', 1, single);
    if (!add('chicken-tikka', 0)) add('butter-chicken', 0);
  }
  if (left >= 119 * Math.min(people, 4)) add('virgin-mojito', 0, Math.min(people, 4));
  if (left >= 129) add('fruit-icecream', 0, Math.min(2, Math.floor(left / 129)));
  const total = pick.reduce((s, x) => s + byId[x.id].portions[x.portion][1] * x.qty, 0);
  return {
    items: pick,
    total,
  };
}
const HELP = () =>
  tx(
    'I can help you with:\n• Recommending dishes, or planning a meal for your group and budget\n• Dish details, spice levels and allergens\n• Adding or removing items (try “2 half chicken biryani”)\n• Offers, coupons and checkout\n• Checking delivery to your pincode, and opening hours\n• Tracking, cancelling or getting the bill for an order\n• Booking a table or a banquet\n• Complaints, feedback, or connecting you to our team',
  );
export function respond(input, ctx, state = {}) {
  const raw = input.trim();
  const t =
    ' ' +
    normaliseInput(
      raw,
      MENU.map((d) => english(d).name),
    )
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s:/₹.-]/gu, ' ')
      .replace(/\s+/g, ' ') +
    ' ';
  const { user, orders = [], cart = [], total = 0, sub = 0, status, now = Date.now() } = ctx;
  const nm = first(user);
  const yes = /\b(yes|yeah|yep|ok|okay|sure|confirm|go ahead|haan|han|ji|theek|done|add all|book it)\b/.test(t);
  const no = /\b(no|nope|cancel that|nahi|nahin|not now|stop)\b/.test(t);

  /* ----- multi-turn flows ----- */
  if (state.flow === 'book') {
    if (no && !/\d/.test(t))
      return {
        text: tx('No problem, I’ve dropped that booking. Anything else?'),
        state: {},
        chips: ['Recommend a dish', 'Show offers'],
      };
    const b = {
      ...state.b,
    };
    if (/\b(change|different|another)\b/.test(t)) {
      if (/time/.test(t)) b.time = null;
      if (/date|day/.test(t)) b.date = null;
      if (/guest|people/.test(t)) b.guests = null;
    }
    b.date = parseDate(t, now) || b.date;
    b.time = parseTime(t) || b.time;
    b.guests = parseGuests(t) || (/^\s*\d{1,2}\s*$/.test(t) && !b.guests ? +t.trim() : b.guests);
    const ph = t.match(/\b([6-9]\d{9})\b/);
    if (ph) b.phone = ph[1];
    if (state.ask === 'name' && raw.length > 1 && !/\d/.test(raw))
      b.name = raw.replace(/^(my name is|i am|this is)\s+/i, '');
    if (state.ask === 'confirm' && yes)
      return {
        text: tx(
          'Done{0}! Table for {1} on {2} at {3} is requested. You’ll get an SMS confirmation on +91 {4}.',
          b.name ? tx(', ') + b.name.split(' ')[0] : '',
          b.guests,
          nice(b.date),
          fmtT(b.time),
          b.phone,
        ),
        action: {
          type: 'book',
          booking: {
            kind: 'table',
            ...b,
            note: 'Booked via Imperial Assistant',
          },
        },
        state: {},
        chips: ['Recommend a dish', 'Show offers'],
      };
    return bookingNext(b);
  }
  if (state.flow === 'ticket') {
    const id = 'TK-' + Math.floor(1000 + Math.random() * 8999);
    return {
      text: tx(
        'Thank you for telling us. I’ve logged this as ticket {0} and alerted the duty manager{1}. We’ll call you within 30 minutes during opening hours. If it’s urgent, WhatsApp {2}.',
        id,
        state.orderId ? tx(' (order {0})', state.orderId) : '',
        BRAND.whatsapp,
      ),
      action: {
        type: 'ticket',
        id,
        text: raw,
        orderId: state.orderId,
      },
      state: {},
      chips: ['Talk to a person', 'Track my order'],
    };
  }
  if (state.flow === 'plan' && no)
    return {
      text: tx('No problem. Want me to adjust it, say for a different budget or more people?'),
      state: {},
      chips: ['Recommend a dish', 'Veg options'],
    };
  if (state.flow === 'plan' && yes) {
    return {
      text: tx('Added the plan to your cart, {0} before taxes. Want me to check out?', inr(state.plan.total)),
      action: {
        type: 'add',
        items: state.plan.items,
      },
      state: {},
      chips: ['Checkout', 'Show my cart'],
    };
  }
  if (state.flow === 'cancel' && yes)
    return {
      text: tx('Cancelling order {0} now.', state.id),
      action: {
        type: 'cancel',
        id: state.id,
      },
      state: {},
      chips: ['Recommend a dish'],
    };
  if (state.flow === 'cancel' && no)
    return {
      text: tx('Okay, your order stays as it is.'),
      state: {},
    };

  /* ----- small talk & help ----- */
  if (has(t, /\b(what can you do|help me|help|options|capabilities|kya kar sakte)\b/) && !findDishes(t).length)
    return {
      text: HELP(),
      chips: ['Plan dinner for 4 under ₹1500', 'Book a table', 'Track my order', 'Show offers'],
    };
  if (has(t, /\b(thanks|thank you|shukriya|dhanyavad|great|awesome)\b/))
    return {
      text: tx('My pleasure{0}. Enjoy your feast!', nm ? tx(', ') + nm : ''),
      chips: ['Checkout', 'Recommend a dish'],
    };
  if (has(t, /\b(bye|goodbye|khuda hafiz|alvida)\b/))
    return {
      text: tx('Khuda hafiz! I’m here whenever you’re hungry.'),
    };

  /* ----- orders: track, cancel, bill, repeat ----- */
  const idm = raw.toUpperCase().match(/IB-?\s?(\d{4,6})/);
  const latest = orders.find((o) => !o.cancelled);
  if (has(t, /\b(cancel)\b/) && has(t, /\b(order|it|my)\b/)) {
    const o = idm ? orders.find((x) => x.id === 'IB-' + idm[1]) : latest;
    if (!o)
      return {
        text: tx('I can’t find an active order to cancel. Share the order ID if you placed it on another device.'),
      };
    if (o.stage > 0)
      return {
        text: tx(
          'Order {0} is already {1}, so the kitchen has started cooking and it can’t be cancelled online. I can raise a request with the manager if something is wrong.',
          o.id,
          o.stageLabel.toLowerCase(),
        ),
        chips: ['Raise a complaint', 'Track my order'],
      };
    return {
      text: tx(
        'Order {0} ({1}) hasn’t been confirmed by the kitchen yet, so you can cancel free of charge. Shall I cancel it?',
        o.id,
        inr(o.total),
      ),
      state: {
        flow: 'cancel',
        id: o.id,
      },
      chips: ['Yes, cancel it', 'No, keep it'],
    };
  }
  if (has(t, /\b(bill|invoice|receipt|gst)\b/)) {
    const o = idm ? orders.find((x) => x.id === 'IB-' + idm[1]) : orders[0];
    return o
      ? {
          text: tx('Here’s the GST invoice for {0}.', o.id),
          action: {
            type: 'invoice',
            id: o.id,
          },
        }
      : {
          text: tx('I don’t see any orders yet, so there’s no bill to show.'),
        };
  }
  if (idm || has(t, /\b(track|where is my|status|kahan hai|kaha hai|how long|kitni der|eta)\b/)) {
    const id = idm ? 'IB-' + idm[1] : latest?.id;
    if (!id)
      return {
        text: tx(
          'I couldn’t find an order yet. Share your order ID (like IB-48217), or place one and I’ll track it live.',
        ),
        chips: ['Recommend a dish'],
      };
    const o = orders.find((x) => x.id === id);
    return {
      text: o
        ? tx(
            '{0} is {1}{2}. Opening live tracking.',
            id,
            o.stage === 0 ? tx('placed and waiting for the kitchen to confirm') : o.stageLabel.toLowerCase(),
            o.stage < 4 ? tx(', arriving in about {0} minutes', o.eta) : '',
          )
        : tx('Opening live tracking for {0}.', id),
      action: {
        type: 'track',
        id,
      },
    };
  }
  if (has(t, /\b(usual|repeat|same as last|last order|reorder|pichla|wahi)\b/)) {
    const last = orders[0];
    if (!last)
      return {
        text: tx('I don’t see a previous order yet. Sign in with your mobile number and I’ll find your history.'),
        chips: ['Sign in', 'Recommend a dish'],
      };
    return {
      text:
        (nm ? tx('{0}, your last order is back in the cart: ', nm) : tx('Your last order is back in the cart: ')) +
        last.items.map((c) => `${c.qty}× ${lineName(c)}`).join(tx(', ')) +
        tx('. Ready to check out?'),
      action: {
        type: 'reorder',
      },
      chips: ['Checkout', 'Show my cart'],
    };
  }
  if (has(t, /\b(points|crown club|loyalty|reward)\b/))
    return user
      ? {
          text: tx(
            '{0}, you have {1} Crown Points (worth {2}). You can redeem up to 20% of an order at checkout, and you earn 5% back on every order.',
            nm,
            user.points,
            inr(user.points),
          ),
        }
      : {
          text: tx(
            'Crown Club members earn 5% back as points on every order, plus 50 welcome points. Sign in with your mobile number to join free.',
          ),
          action: {
            type: 'signin',
          },
        };
  if (has(t, /\b(sign in|login|log in|register|sign up)\b/))
    return user
      ? {
          text: tx('You’re already signed in as {0}.', user.name),
        }
      : {
          text: tx('Opening sign in. You’ll just need your mobile number and a one-time code.'),
          action: {
            type: 'signin',
          },
        };

  /* ----- bookings ----- */
  if (has(t, /\b(banquet|wedding|walima|nikah|engagement|reception|hall|event|corporate|party hall)\b/))
    return {
      text:
        tx(
          'Our banquet floor hosts weddings, walimas, engagements, birthdays and corporate dinners with custom Mughlai menus.',
        ) +
        ' ' +
        (parseGuests(t) || t.match(/\b(\d{2,4})\b/)
          ? tx(
              'I’ll open the enquiry form with your guest count filled in; our events team calls back within 24 hours.',
            )
          : tx('I’ll open the enquiry form; our events team calls back within 24 hours.')),
      action: {
        type: 'banquet',
        guests: parseGuests(t) || (t.match(/\b(\d{2,4})\b/) ? +t.match(/\b(\d{2,4})\b/)[1] : null),
        date: parseDate(t, now),
      },
    };
  if (has(t, /\b(table|reserve|reservation|book a|booking|seat)\b/)) {
    const b = {
      date: parseDate(t, now),
      time: parseTime(t),
      guests: parseGuests(t),
      name: user?.name,
      phone: user?.phone,
    };
    return bookingNext(b, true);
  }

  /* ----- support ----- */
  if (has(t, /\b(complain|complaint|problem|issue|wrong|missing|cold|late|bad|refund|not good|kharab|galat)\b/)) {
    if (
      raw.split(/\s+/).length >= 5 &&
      has(t, /\b(cold|late|missing|wrong|spilled|spilt|stale|bad|raw|undercooked|rude|charged)\b/)
    )
      return respond(raw, ctx, {
        flow: 'ticket',
        orderId: latest?.id,
      });
    return {
      text: tx(
        'I’m sorry about that{0}. Please tell me what went wrong{1}, and I’ll log it for the manager right away.',
        nm ? tx(', ') + nm : '',
        latest ? tx(' (order {0})', latest.id) : '',
      ),
      state: {
        flow: 'ticket',
        orderId: latest?.id,
      },
    };
  }
  if (has(t, /\b(human|person|agent|manager|call me|talk to|speak to|staff)\b/))
    return {
      text: tx(
        'I’ve asked our team to call you{0}. You can also reach them directly on WhatsApp at {1} or call {2} between {3}.',
        user ? ` on +91 ${user.phone}` : '',
        BRAND.whatsapp,
        BRAND.phone,
        BRAND.hours.split(',')[0],
      ),
      action: {
        type: 'handoff',
      },
    };

  /* ----- info ----- */
  const pin = t.match(/\b(\d{6})\b/);
  if (pin || has(t, /\b(deliver|delivery|pincode|area|radius)\b/)) {
    if (pin)
      return serviceable(pin[1])
        ? {
            text: tx(
              'Good news, we deliver to {0}. Delivery is free above {1}, otherwise {2}. Most orders arrive in 35 to 50 minutes.',
              pin[1],
              inr(BRAND.freeDeliveryAbove),
              inr(BRAND.deliveryFee),
            ),
          }
        : {
            text: tx(
              'Sorry, {0} is outside our delivery area right now. You can choose Takeaway, or call us to check.',
              pin[1],
            ),
            chips: ['Opening hours', 'Show offers'],
          };
    return {
      text: tx(
        'We deliver across our local area (pincode check at checkout). Minimum order {0}, free delivery above {1}, otherwise {2}. Tell me your pincode and I’ll check.',
        inr(LIMITS.minOrder),
        inr(BRAND.freeDeliveryAbove),
        inr(BRAND.deliveryFee),
      ),
    };
  }
  if (has(t, /\b(open|close|closed|hours|timing|timings|kab|what time)\b/))
    return {
      text: tx(
        '{0}. We’re open {1}. When we’re closed you can still pre-order for later.',
        tx(status?.label || ''),
        BRAND.hours,
      ),
    };
  if (has(t, /\b(where|address|location|located|kahan|map|directions)\b/))
    return {
      text: tx(
        'You’ll find us at {0}. Family dining, the Banquet and the rooftop Cafe are all in the same building.',
        BRAND.address,
      ),
    };
  if (has(t, /\b(pay|payment|upi|card|cod|cash)\b/) && !has(t, /\b(checkout)\b/))
    return {
      text: tx(
        'You can pay by UPI (Google Pay, PhonePe, Paytm, BHIM or any UPI ID), credit or debit card, net banking, wallets, or cash on delivery. Online payments go through a PCI-DSS compliant gateway.',
      ),
    };
  if (has(t, /\b(checkout|place order|confirm order|order now|proceed)\b/)) {
    if (!cart.length)
      return {
        text: tx(
          'Your cart is empty right now. Tell me what you’d like, for example “2 chicken dum biryani and 1 butter chicken”.',
        ),
        chips: ['Recommend a dish', 'Plan dinner for 4 under ₹1500'],
      };
    if (sub < LIMITS.minOrder)
      return {
        text: tx(
          'Your cart is {0}; the minimum order is {1}. Add a bread basket or a mojito?',
          inr(sub),
          inr(LIMITS.minOrder),
        ),
        chips: ['Add bread basket', 'Add virgin mojito'],
      };
    return {
      text: tx(
        'Opening secure checkout for {0}.{1}',
        inr(total),
        user ? ' ' + tx('Your details and saved address are ready.') : '',
      ),
      action: {
        type: 'checkout',
      },
    };
  }
  const code = Object.keys(COUPONS).find((c) => t.includes(c.toLowerCase()));
  if (code)
    return {
      text:
        sub >= COUPONS[code].min
          ? tx('{0} applied: {1}.', code, COUPONS[code].label)
          : tx(
              '{0} is saved. It unlocks once your food total reaches {1} (now {2}).',
              code,
              inr(COUPONS[code].min),
              inr(sub),
            ),
      action: {
        type: 'coupon',
        code,
      },
    };
  if (has(t, /\b(offer|offers|coupon|discount|deal|code)\b/))
    return {
      text:
        tx('Live offers:\n') +
        Object.entries(COUPONS)
          .map(([c, v]) => `• ${c}: ${v.label}`)
          .join('\n') +
        tx('\nSay “apply IMPERIAL10” and I’ll add it.'),
      chips: ['Apply IMPERIAL10', 'Apply FEAST150'],
    };

  /* ----- cart ----- */
  if (has(t, /\b(clear|empty|reset)\b/) && has(t, /\b(cart|order|basket)\b/))
    return {
      text: tx('Your cart is now empty. Shall I suggest something?'),
      action: {
        type: 'clear',
      },
      chips: ['Recommend a dish'],
    };
  const found = findDishes(t);
  if (found.length && has(t, /\b(remove|delete|hatao|minus|without)\b/))
    return {
      text: tx('Removed {0} from your order.', found.map((h) => h.d.name).join(tx(', '))),
      action: {
        type: 'remove',
        ids: found.map((h) => h.d.id),
      },
      chips: ['Show my cart', 'Checkout'],
    };
  if (has(t, /\b(cart|my order|basket)\b/) && !found.length)
    return cart.length
      ? {
          text:
            tx('In your cart:\n') +
            cart.map((c) => `• ${c.qty}× ${byId[c.id].name} (${tx(byId[c.id].portions[c.portion][0])})`).join('\n') +
            tx('\nTotal {0} with taxes.', inr(total)),
          chips: ['Checkout', 'Add bread basket'],
          action: {
            type: 'cart',
          },
        }
      : {
          text: tx('Your cart is empty. Shall I recommend something?'),
          chips: ['Recommend a dish'],
        };

  /* ----- dish knowledge ----- */
  if (found.length && has(t, /\b(price|cost|kitna|kitne|how much|rate)\b/))
    return {
      text:
        found
          .map(({ d }) => `${d.name}: ` + d.portions.map(([l, p]) => `${tx(l)} ${inr(p)}`).join(tx(', ')))
          .join('\n') + tx('\nShall I add one?'),
      cards: found.slice(0, 3).map((h) => h.d.id),
    };
  if (found.length && has(t, /\b(allerg|contain|nuts?|dairy|gluten|egg|lactose|ingredients|what is in|made of)\b/)) {
    const d = found[0].d;
    const c = CONTAINS(d);
    return {
      text: tx(
        '{0}: {1} It typically contains {2}. This is indicative; for a serious allergy please confirm with our staff before ordering.',
        d.name,
        d.desc,
        c.length ? c.map((x) => tx(x)).join(tx(', ')) : tx('none of the common allergens we track'),
      ),
      cards: [d.id],
    };
  }
  if (found.length && has(t, /\b(spicy|hot|teekha|mild|spice)\b/)) {
    const d = found[0].d;
    return {
      text: tx(
        '{0} is {1}. {2}',
        d.name,
        tx(SPICE_WORDS[d.spice]),
        d.spice >= 2 ? tx('Add “less spicy” as a cooking note at checkout and the kitchen will tone it down.') : '',
      ),
      cards: [d.id],
    };
  }
  if (found.length && has(t, /\b(tell me about|what is|describe|details|info|show)\b/)) {
    const d = found[0].d;
    return {
      text: tx('{0} ({1}, ready in about {2} min): {3}', d.name, d.veg ? tx('veg') : tx('non-veg'), d.time, d.desc),
      cards: [d.id],
      action: {
        type: 'open',
        id: d.id,
      },
    };
  }
  const wantsAdd =
    has(t, /\b(add|order|want|give|send|chahiye|dena|lao|i ll have|get me|need)\b/) ||
    /\b\d+\b/.test(t) ||
    Object.keys(NUM).some((n) => t.includes(` ${n} `)) ||
    /\b(half|full|family)\b/.test(t);
  if (found.length && wantsAdd) {
    const items = found.map(({ d, at }) => ({
      id: d.id,
      qty: qtyBefore(t, at),
      portion: portionFor(d, t, at),
    }));
    const line = items
      .map((x) => `${x.qty}× ${byId[x.id].name} (${tx(byId[x.id].portions[x.portion][0])})`)
      .join(tx(', '));
    const hasBread = cart.some((c) => byId[c.id].cat === 'bread') || items.some((x) => byId[x.id].cat === 'bread');
    const curry = items.some((x) => ['curry', 'veg'].includes(byId[x.id].cat));
    return {
      text: tx(
        'Added {0}.{1}',
        line,
        curry && !hasBread
          ? ' ' + tx('That curry needs bread: shall I add a bread basket?')
          : ' ' + tx('Anything to go with it? Raita, a bread basket or a chilled mojito pair beautifully.'),
      ),
      action: {
        type: 'add',
        items,
      },
      chips: curry && !hasBread ? ['Add bread basket', 'Checkout'] : ['Add virgin mojito', 'Checkout'],
    };
  }
  if (found.length)
    return {
      text: tx('Here’s what I found. Tap + to add, or tell me how many and which size.'),
      cards: found.slice(0, 4).map((h) => h.d.id),
    };

  /* ----- recommendations & planning ----- */
  const people =
    parseGuests(t) ||
    (t.match(/\b(\d{1,2})\s*(?:of us|people|persons|log)?\b/) &&
    has(t, /\b(plan|dinner|lunch|meal|feast|family|group)\b/)
      ? +t.match(/\b(\d{1,2})\b/)[1]
      : null);
  const budget = parseBudget(t);
  if ((people || budget) && has(t, /\b(plan|dinner|lunch|meal|feast|family|group|people|budget|under|suggest|for)\b/)) {
    const n = people || 2;
    const veg = has(t, /\b(veg|vegetarian|shakahari)\b/);
    const plan = planMeal(n, budget, veg);
    if (!plan.items.length)
      return {
        text: tx(
          'With {0} for {1}, the best fit is {2} half Chicken Dum Biryani at {3} each. Shall I add that?',
          inr(budget),
          n,
          n,
          inr(149),
        ),
        state: {
          flow: 'plan',
          plan: {
            items: [
              {
                id: 'chicken-dum',
                portion: 0,
                qty: n,
              },
            ],
            total: 149 * n,
          },
        },
        chips: ['Yes, add it'],
      };
    return {
      text:
        (veg
          ? budget
            ? tx('Here’s a vegetarian feast for {0} within {1}:\n', n, inr(budget))
            : tx('Here’s a vegetarian feast for {0}:\n', n)
          : budget
            ? tx('Here’s a feast for {0} within {1}:\n', n, inr(budget))
            : tx('Here’s a feast for {0}:\n', n)) +
        plan.items.map((x) => `• ${x.qty}× ${byId[x.id].name} (${tx(byId[x.id].portions[x.portion][0])})`).join('\n') +
        tx('\nFood total {0} before GST and packaging. Add everything to your cart?', inr(plan.total)),
      state: {
        flow: 'plan',
        plan,
      },
      cards: [...new Set(plan.items.map((x) => x.id))].slice(0, 3),
      chips: ['Yes, add all', 'No thanks'],
    };
  }
  if (has(t, /\b(veg|vegetarian|shakahari|no meat)\b/))
    return {
      text: tx('Vegetarian picks, marked with the green FSSAI symbol:'),
      cards: MENU.filter((d) => d.veg && d.cat !== 'sweet')
        .slice(0, 5)
        .map((d) => d.id),
    };
  if (has(t, /\b(spicy|hot|teekha|mirchi)\b/))
    return {
      text: tx('For spice lovers, these bring the heat:'),
      cards: MENU.filter((d) => d.spice >= 3)
        .slice(0, 5)
        .map((d) => d.id),
    };
  if (has(t, /\b(mild|not spicy|kids|children|less spicy)\b/))
    return {
      text: tx('Gentle, creamy and kid-friendly:'),
      cards: MENU.filter((d) => d.spice <= 1 && !['sweet', 'bread'].includes(d.cat))
        .slice(0, 5)
        .map((d) => d.id),
    };
  if (has(t, /\b(quick|fast|jaldi|hurry)\b/))
    return {
      text: tx('Ready in 15 minutes or less:'),
      cards: MENU.filter((d) => d.time <= 15)
        .slice(0, 5)
        .map((d) => d.id),
    };
  if (has(t, /\b(dessert|sweet|meetha|drink|beverage|cold)\b/))
    return {
      text: tx('To finish on a sweet or refreshing note:'),
      cards: MENU.filter((d) => d.cat === 'sweet').map((d) => d.id),
    };
  if (has(t, /\b(recommend|suggest|best|special|popular|signature|famous|kya khaye|what should|hungry|surprise)\b/))
    return {
      text: nm
        ? tx(
            '{0}, our guests’ favourites, straight from the dum. The Imperial Special Kebab Biryani is the crown jewel.',
            nm,
          )
        : tx('Our guests’ favourites, straight from the dum. The Imperial Special Kebab Biryani is the crown jewel.'),
      cards: MENU.filter((d) => d.tags.includes('Signature') || d.tags.includes('Bestseller'))
        .slice(0, 4)
        .map((d) => d.id),
      chips: ['Plan dinner for 4 under ₹1500', 'Veg options'],
    };
  if (has(t, /\b(hi|hello|hey|salaam|salam|assalam|adaab|namaste|namaskar|good (morning|evening|afternoon))\b/))
    return {
      text: nm
        ? tx('Adaab, {0}! Good to see you again. Your usual, or something new today?', nm)
        : tx('Adaab! I’m the Imperial Assistant. Craving biryani, kebabs or a family feast?'),
      chips: nm
        ? ['Repeat last order', 'Recommend a dish', 'My points']
        : ['Recommend a dish', 'Plan dinner for 4 under ₹1500', 'Book a table'],
    };
  return {
    text: tx('I didn’t quite catch that. ') + HELP(),
    chips: ['Recommend a dish', 'Book a table', 'Track my order', 'Talk to a person'],
  };
}
function bookingNext(b, fresh) {
  const st = (ask) => ({
    flow: 'book',
    b,
    ask,
  });
  const pre = fresh ? tx('Happy to book you a table.') + ' ' : '';
  if (!b.guests)
    return {
      text: pre + tx('How many guests?'),
      state: st('guests'),
      chips: ['2 people', '4 people', '6 people'],
    };
  if (!b.date)
    return {
      text: pre + tx('Table for {0}. Which day?', b.guests),
      state: st('date'),
      chips: ['Today', 'Tomorrow', 'Saturday'],
    };
  if (!b.time)
    return {
      text: pre + tx('{0} for {1}. What time? We seat from 12:30 PM to 10 PM.', nice(b.date), b.guests),
      state: st('time'),
      chips: ['1:30 pm', '8 pm', '9 pm'],
    };
  const [h] = b.time.split(':').map(Number);
  if (h < 12 || h > 22) {
    b.time = null;
    return {
      text: tx('We seat guests between 12:30 PM and 10 PM. Which time in that window works?'),
      state: st('time'),
      chips: ['1:30 pm', '8 pm', '9 pm'],
    };
  }
  if (!b.phone)
    return {
      text: tx('Which mobile number should we send the confirmation to?'),
      state: st('phone'),
    };
  if (!b.name)
    return {
      text: tx('And the name for the booking?'),
      state: st('name'),
    };
  return {
    text: tx(
      'Please confirm: table for {0}, {1} at {2}, under {3} (+91 {4}).',
      b.guests,
      nice(b.date),
      fmtT(b.time),
      b.name,
      b.phone,
    ),
    state: st('confirm'),
    chips: ['Yes, book it', 'Change time'],
  };
}
