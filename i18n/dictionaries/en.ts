import type { Dictionary } from "@/i18n/types";
import { KUHNYA_NAME, KUHNYA_PUBLIC_SLUG } from "@/lib/programs/kuhnya";

export const en: Dictionary = {
  meta: {
    title: "Vessie Nay | Holistic Nutritionist & Type 2 Diabetes Practitioner",
    description:
      "Vessie Nay - Holistic Nutritionist (B.Med.Sc. Hons) & NHS Type 2 Diabetes Practitioner. Lasting weight loss, blood-sugar balance and diabetes remission through food, mindset and real support. Group programs online.",
    keywords: [
      "holistic nutritionist",
      "type 2 diabetes remission",
      "insulin resistance",
      "lasting weight loss",
      "blood sugar balance",
      "NHS diabetes practitioner",
      "weight loss coach",
      "menopause nutrition",
      "Hashimoto thyroid nutrition",
      "healthy meal plan",
      "delicious diet food",
      "before after weight loss",
    ],
    ogAlt: "Vessie Nay - Holistic Nutritionist & Diabetes Practitioner",
  },
  nav: {
    items: [
      {
        label: "Programs",
        href: "#programs",
        children: [
          { label: "21 Days Slimmer & Happier", href: "/en/programs/21-dni" },
          { label: "Live Without Resistance", href: "/en/programs/3-mes" },
          { label: KUHNYA_NAME.en, href: `/en/programs/${KUHNYA_PUBLIC_SLUG}` },
          { label: "Summer - slim and calm", href: "/en/programs/lyato" },
          { label: "Reprogram Your Appetite", href: "/en/programs/klub" },
          { label: "All programmes", href: "/en/programs" },
        ],
      },
      { label: "Results", href: "#results" },
      { label: "Method", href: "#method" },
      { label: "About", href: "#about" },
      { label: "FAQ", href: "#faq" },
      { label: "Blog", href: "/en/blog" },
      { label: "Contact", href: "#contact" },
    ],
    cta: "See the programs",
  },
  hero: {
    eyebrow: "Holistic Nutritionist · NHS Diabetes Practitioner",
    title: "Lose ",
    titleAccent: "5-15 kg",
    titleAfter: " for good - without hunger or another diet",
    subtitle:
      "For busy women with insulin resistance, pre-diabetes or Type 2 Diabetes. Delicious family food, a clear structure and real support - a method from England with a 94% success rate.",
    bullets: [
      "Your first 3-5 kg in just 21 days",
      "Stable blood sugar and more energy",
      "No calorie counting, hours in the kitchen or special shops",
    ],
    primaryCta: "Choose your starting point",
    freeMenuCta: "Free 2-day menu",
    ratingLabel: "5.0 on Google",
    trustLine: "hundreds of clients in 15 countries",
    award: "National award for contribution to fighting insulin resistance",
    successValue: "94%",
    successLabel: "client success rate",
    imageAlt: "Vessie Nay, Holistic Nutritionist",
  },
  proof: {
    eyebrow: "Results, not promises",
    title: "Real clients. Real numbers.",
    items: [
      {
        value: "−19.5 kg",
        label: "in 4.5 months",
        name: "Slavina",
        note: "while caring for her new baby",
      },
      {
        value: "−15 kg",
        label: "in just over 2 months",
        name: "Rosi",
        note: "and no longer insulin resistant",
      },
      {
        value: "Remission",
        label: "of Type 2 Diabetes in 6 months",
        name: "Patricia",
        note: "“I feel calm about my two children.”",
      },
      {
        value: "−31 cm",
        label: "off her measurements",
        name: "Kati",
        note: "reached her goal of 58 kg",
      },
      {
        value: "−28 cm",
        label: "in 21 days",
        name: "Hrisi",
        note: "mostly from her tummy",
      },
      {
        value: "−5 kg",
        label: "in 6 weeks",
        name: "Desislava",
        note: "with her blood sugar under control",
      },
    ],
    credentials: [
      "B.Med.Sc. (Hons)",
      "NHS Diabetes Practitioner",
      "Cambridge DEP",
      "10+ years of experience",
      "Clients in 15 countries",
    ],
    disclaimer:
      "Results vary from person to person and depend on each client's starting point and consistency.",
  },
  programs: {
    eyebrow: "Choose your start",
    title: "Programs",
    subtitle:
      "Three clear paths - depending on how much you want to lose and how much support you need.",
    items: [
      {
        badge: "Great start",
        title: "21 Days Slimmer & Happier",
        duration: "21 days",
        price: "",
        description:
          "Lose 3-5 kg in 21 days and learn to eat balanced, delicious food for life.",
        features: [
          "Quick recipes and menus",
          "Videos on building your plate",
          "A clear daily structure",
        ],
        cta: "Join now",
        href: "/programs/21-dni",
        image: "/images/7.jpg",
      },
      {
        badge: "Most popular",
        title: "Live Without Resistance",
        duration: "3 months",
        price: "group program",
        description:
          "Lose 5-15 kg for good and get on top of insulin resistance - with full support.",
        features: [
          "Weekly group sessions on Zoom",
          "Delicious family-friendly menu",
          "Structure, motivation and support",
        ],
        cta: "Apply now",
        href: "/programs/3-mes",
        highlight: true,
        image: "/images/6.jpg",
      },
      {
        badge: "Just 7-10 min a day",
        title: "Reprogram Your Appetite",
        duration: "monthly club",
        price: "",
        description:
          "Let go of stress, emotional eating and cravings for sweets and pastries.",
        features: [
          "Short daily practices",
          "Life without constant cravings",
          "Calm and control",
        ],
        cta: "Learn more",
        href: "/programs/klub",
        image: "/images/12.jpg",
      },
    ],
    trustLine: "Secure payment via Stripe · confirmation and access by email",
    helpText: "Not sure which program is right for you?",
    helpCta: "Message me - I'll help you choose",
    moreTitle: "More programs",
    wasLabel: "instead of",
  },
  guides: {
    eyebrow: "Guides",
    title: "Guides & handbooks",
    subtitle:
      "Short PDF guides with recipes and clear steps - a small first step to feel the method this week.",
    cta: "Get the guide",
    badge: "PDF guide",
  },
  results: {
    eyebrow: "Transformations",
    title: "Before & after - real clients",
    subtitle:
      "No hunger and no yo-yo - just delicious food, a clear structure and support.",
    beforeLabel: "Before",
    afterLabel: "After",
    collageCaption: "Valya - now FREE of insulin resistance, lighter and more confident for good",
    pairCaptions: [
      "Ani - after a lot of stress. Today 30 kg lighter, with more energy and self-belief",
      "A new shape and new confidence",
      "A couple after the “LIVE without resistance” programme",
    ],
    videosTitle: "Hear it from them",
    playLabel: "Play video",
    cta: "I want results like these - message me",
  },
  googleReviews: {
    title: "Google reviews",
    aggregateRating: "5.0",
    reviewCount: "12+",
    reviewCountLabel: "Google reviews",
    postedOnLabel: "Google",
    ctaLabel: "See all reviews on Google",
    items: [
      {
        name: "Kate M.",
        rating: 5,
        date: "3 months ago",
        quote:
          "What I like most about Vessie is her attentiveness. She listens to my problems (poor sleep, stress, changing hormones) and tailors advice to my needs. I changed my pre-bedtime routine and already wake up fresher and more energised.",
      },
      {
        name: "Sarah L.",
        rating: 5,
        date: "5 months ago",
        quote:
          "I always thought I ate healthily until I met Vessie. She completely transformed how I think about food - my energy returned and my endurance increased noticeably. Professional, sincere and very knowledgeable.",
      },
      {
        name: "Helen R.",
        rating: 5,
        date: "8 months ago",
        quote:
          "I struggled with menopause symptoms for four years - hot flashes, brain fog, terrible mood swings. A friend recommended Vessie. After the second week I started feeling better. Diet really was a game-changer.",
      },
      {
        name: "Maria P.",
        rating: 5,
        date: "1 year ago",
        quote:
          "The approach is holistic - not just a menu but a mindset shift. I feel genuine support at every step. Results come quickly and last. Highly recommend for anyone with insulin resistance.",
      },
    ],
  },
  audience: {
    eyebrow: "Who it's for",
    title: "Is this for you?",
    yesTitle: "Yes, if:",
    yes: [
      "You have insulin resistance, pre-diabetes or Type 2 Diabetes",
      "The weight won't shift, however hard you try",
      "You feel bloated and run out of energy by the afternoon",
      "Sweets and pastries keep calling your name",
      "You're tired of yo-yo diets",
      "You want food the whole family will eat",
    ],
    noTitle: "No, if:",
    no: [
      "You're looking for a pill or a 7-day miracle",
      "You want to starve yourself and count calories",
      "You can't give yourself 15-30 minutes a day",
    ],
    cta: "See the programs",
  },
  method: {
    eyebrow: "The method",
    title: "Why does the method work so well?",
    subtitle:
      "The latest in medicine plus the psychology of success. That's why it works where diets don't.",
    highlight: "The first programme in Bulgaria built on a new, different method",
    pillars: [
      {
        title: "A flatter tummy",
        text: "Lose the fat and speed up your metabolism - with support for your liver and thyroid.",
      },
      {
        title: "Balanced blood sugar",
        text: "Stable blood sugar for more energy and a better mood - no crashes, no cravings.",
      },
      {
        title: "A new mindset",
        text: "A clear structure, motivation and support, so you never have to start again on Monday.",
      },
    ],
    foodTitle: "This is what you eat on the programs",
    foodNote:
      "No hunger, no sad salads. Every photo is from the real menus clients receive.",
    highlights: [
      "Delicious and filling",
      "Easy recipes for busy days",
      "Family-friendly",
      "No specialist shops",
    ],
  },
  about: {
    eyebrow: "About me",
    title: "Hi, I'm Vessie Nay",
    paragraphs: [
      "I'm a Holistic Nutritionist with a medical degree (B.Med.Sc. Hons) and an NHS Diabetes Practitioner in England. I specialise in insulin resistance, Type 2 Diabetes and lasting weight loss.",
      "I've helped hundreds of patients and clients in 15 countries lose weight without hunger and get their blood sugar under control - instead of relying on medication alone.",
    ],
    credentials: [
      "B.Med.Sc. (Hons), Medical University graduate",
      "NHS Type 2 Diabetes Practitioner",
      "Cambridge DEP - weight management",
      "Speaker & motivational team coach",
    ],
    award: "National award for contribution to fighting insulin resistance",
    cta: "See the programs",
    communityCta: "Join the community",
    communityHref: "/{locale}/programs/klub",
  },
  leadMagnet: {
    title: "Free: your colourful 2-day slimming menu",
    subtitle:
      "Tasty, balanced and easy - get a taste of the method that helps hundreds get healthier and more confident.",
    placeholder: "Your best email",
    button: "Send me the menu",
    consent:
      "I agree to receive emails with tips, recipes and helpful content. You can unsubscribe at any time.",
    success: "Check your inbox - your menu is on the way! 🎉",
    error: "Something went wrong. Please try again.",
  },
  faq: {
    title: "Frequently asked questions",
    subtitle: "Answers to what people ask me most before we start.",
    contactCta: "Another question? Message me",
    items: [
      {
        q: "Is this just another diet?",
        a: "No. No hunger, no bans and no calorie counting. You add the right food, a clear structure, motivation and support - that's why the results last for life.",
      },
      {
        q: "Will it work if I have insulin resistance, Hashimoto's or I'm in menopause?",
        a: "Yes - the programs are built for exactly this: insulin resistance, pre-diabetes and Type 2 Diabetes, an underactive thyroid, Hashimoto's, fatty liver and menopause. The whole method is built around stable blood sugar.",
      },
      {
        q: "Which program should I choose?",
        a: `For a quick, easy start - “21 Days Slimmer & Happier”. If your days are full and you want ideas for quick healthy meals - “${KUHNYA_NAME.en}”. If you have more than 5 kg to lose or insulin resistance - the 3-month “Live Without Resistance” with group support. If cravings and emotional eating are your main struggle - the “Reprogram Your Appetite” club.`,
      },
      {
        q: "How much time do I need each day?",
        a: "15-30 minutes a day for food and movement. The 3-month program also has one weekly Zoom session (about an hour) - from the comfort of your home.",
      },
      {
        q: "Do I need to spend hours cooking or buy expensive products?",
        a: "No. Recipes are quick, filling and use everyday supermarket ingredients - the whole family enjoys them.",
      },
      {
        q: "Can it really help with Type 2 Diabetes?",
        a: "Yes - my approach is built around lasting blood-sugar balance and diabetes remission, drawing on my work as an NHS Diabetes Practitioner with hundreds of patients.",
      },
      {
        q: "How do the programs work and how do I get access?",
        a: "Everything is online. After payment you get a confirmation and access by email - menus, recipes, videos and a clear structure, plus group Zoom sessions with me.",
      },
    ],
  },
  finalCta: {
    title: "The first step is the hardest. Let's take it together.",
    subtitle: "Choose a program today - or start for free with the 2-day menu.",
    primaryCta: "Choose your starting point",
    freeMenuTitle: "Not ready yet?",
    freeMenuText:
      "Get the free 2-day menu and try the method at home - tasty, balanced and easy.",
    freeMenuCta: "Send me the menu",
    contactTitle: "Got a question? Message me directly",
  },
  stickyCta: {
    label: "Choose your starting point",
  },
  blog: {
    title: "The Healthy & Confident blog",
    subtitle:
      "Practical, science-based articles on blood sugar, weight loss, mindset and feeling your best.",
    readMore: "Read article",
    backToBlog: "Back to blog",
    empty: "New articles are coming soon. Check back shortly.",
    minRead: "min read",
    related: "Keep reading",
  },
  contact: {
    messengerLabel: "Messenger",
    messengerText: "Message us",
    phoneLabel: "Mobile (Viber / WhatsApp)",
    whatsappLabel: "Viber / WhatsApp",
    whatsappText: "Message us",
  },
  events: {
    eyebrow: "Coming up",
    cta: "View details",
  },
  shop: {
    eyebrow: "Shop",
    title: "Buy online",
    subtitle: "Choose a product and pay securely via Stripe.",
    cta: "View product",
  },
  footer: {
    tagline:
      "Holistic Nutritionist & NHS Diabetes Practitioner. Lasting weight loss, balanced blood sugar and confidence - from the inside out.",
    rights: "All rights reserved.",
    columns: [
      {
        title: "Explore",
        links: [
          { label: "About", href: "/en#about" },
          { label: "Meals", href: "/en#food" },
          { label: "Programs", href: "/en/programs" },
          { label: "Products", href: "/en/products" },
          { label: "Guides", href: "/en/guides" },
          { label: "Results", href: "/en#results" },
          { label: "Google reviews", href: "/en#google-reviews" },
          { label: "Blog", href: "/en/blog" },
          { label: "Contact", href: "/en#contact" },
        ],
      },
      {
        title: "Programs",
        links: [
          { label: "All programmes", href: "/en/programs" },
          { label: "Summer - slim and calm", href: "/en/programs/lyato" },
          { label: "21 Days Slimmer & Happier", href: "/en/programs/21-dni" },
          { label: "Live Without Resistance", href: "/en/programs/3-mes" },
          { label: KUHNYA_NAME.en, href: `/en/programs/${KUHNYA_PUBLIC_SLUG}` },
          { label: "Reprogram Your Appetite", href: "/en/programs/klub" },
        ],
      },
    ],
    legalPrivacy: "Privacy",
    legalTerms: "Terms",
    legalSupport: "Support",
  },
  legal: {
    updatedLabel: "Last updated",
    updatedDate: "29 August 2026",
    privacy: {
      title: "Privacy policy",
      description:
        "How Healthy & Confident collects, uses and protects personal data on the website, in emails, at checkout and in Zoom meetings.",
      sections: [
        {
          heading: "Who we are",
          paragraphs: [
            "healthyandconfident.co.uk is run by Vessie Nay, a holistic nutritionist working in the United Kingdom and Bulgaria. For privacy questions: vessie@healthyandconfident.co.uk.",
          ],
        },
        {
          heading: "What we collect",
          paragraphs: [
            "Name, email and phone when you sign up for a guide, form, programme or purchase.",
            "Form answers, audience tags and contact history (emails, purchases, Zoom attendance).",
            "Site-visit data (page, device, traffic source) and advertising events (Meta Pixel) when enabled.",
            "Payments are processed by Stripe. We do not store card numbers. Stripe sends us order status, email and amount.",
          ],
        },
        {
          heading: "Zoom meetings",
          paragraphs: [
            "If you join our Zoom meeting with an email we already hold as a contact, we receive join and leave events (and meeting start/end). We use them for the live button on the site and to record attendance.",
            "We do not store Zoom passwords and we do not call the Zoom API with your data beyond these webhook events.",
          ],
        },
        {
          heading: "Why we use it",
          paragraphs: [
            "To send materials, reminders and programme information you asked for.",
            "To process payment, product access and follow-up support.",
            "To improve the site and, if enabled, to measure ads. Personal data sent to Meta is hashed where applicable.",
          ],
        },
        {
          heading: "Who we share it with",
          paragraphs: [
            "Service providers needed to run the service: hosting, database (Supabase), payments (Stripe), email/SMS sending, Zoom for meeting events, and Meta if the pixel is active.",
            "We do not sell contact lists.",
          ],
        },
        {
          heading: "Your rights",
          paragraphs: [
            "Under UK GDPR you can request access, correction, deletion, restriction, portability or object to processing, and you can unsubscribe from marketing emails via the link in every email.",
            "You may complain to the UK Information Commissioner’s Office (ICO). To exercise your rights, email vessie@healthyandconfident.co.uk.",
          ],
        },
        {
          heading: "Retention",
          paragraphs: [
            "We keep data while you have an active subscription, purchase or a legitimate interest (e.g. accounting), or until you ask us to delete it, unless the law requires a longer period.",
          ],
        },
      ],
    },
    terms: {
      title: "Terms of use",
      description:
        "Terms for using the Healthy & Confident website, programmes, purchases and Zoom meetings.",
      sections: [
        {
          heading: "The service",
          paragraphs: [
            "The site offers information, nutrition and lifestyle programmes, guides and related meetings. Content is educational. It is not a medical diagnosis, treatment or a substitute for advice from a doctor.",
          ],
        },
        {
          heading: "Communication",
          paragraphs: [
            "By leaving your email or buying a product you agree to receive related messages (confirmations, access, reminders). You can stop marketing emails at any time via Unsubscribe.",
          ],
        },
        {
          heading: "Payments",
          paragraphs: [
            "Payments are processed by Stripe. Prices are shown on the product or programme page. After a successful purchase you receive confirmation at the email you provided.",
            "For invoices, access or refunds: vessie@healthyandconfident.co.uk.",
          ],
        },
        {
          heading: "Zoom",
          paragraphs: [
            "Some meetings take place on Zoom. The join link appears on the site or in email. You must follow Zoom’s rules and must not record or share the meeting without permission.",
          ],
        },
        {
          heading: "Intellectual property",
          paragraphs: [
            "Texts, recipes, videos and programme materials are for personal use. Do not resell them or publish them as your own.",
          ],
        },
        {
          heading: "Governing law",
          paragraphs: [
            "These terms are governed by the laws of England and Wales. If any part is invalid, the rest still applies.",
          ],
        },
      ],
    },
    support: {
      title: "Support",
      description:
        "How to reach Healthy & Confident about programmes, payments, emails and Zoom meetings.",
      sections: [
        {
          heading: "How to contact us",
          paragraphs: [
            "Email or Viber / WhatsApp is fastest. Include what happened and the email you used to sign up or pay.",
          ],
        },
        {
          heading: "Programmes and access",
          paragraphs: [
            "If you did not receive access after payment, check spam and write to us from the email used in the Stripe order.",
          ],
        },
        {
          heading: "Emails",
          paragraphs: [
            "To stop the newsletter, use Unsubscribe at the bottom of the email. If the link fails, write to us and we will remove you manually.",
          ],
        },
        {
          heading: "Zoom meetings",
          paragraphs: [
            "The join link is on the site (the live button while a meeting is running) or in the email we sent. If you cannot join, send a screenshot of the error and the meeting time.",
          ],
        },
      ],
    },
  },
  popup: {
    defaultTitle: "FREE: Tame Your Cravings",
    defaultMessage:
      "Get the free 2-day slimming menu and learn how to set yourself free from cravings while improving your weight and blood sugar.",
    defaultCta: "Send it to me",
  },
  unsubscribe: {
    title: "Email unsubscribe",
    helpBody: "Use the “Unsubscribe” link at the bottom of an email you received from us.",
    confirmTitle: "Unsubscribe?",
    confirmBody: "{email} will stop receiving marketing emails from Healthy & Confident.",
    confirmButton: "Yes, unsubscribe me",
    successTitle: "You're unsubscribed",
    successBody:
      "You won't receive marketing emails from Healthy & Confident anymore. You may still get transactional messages when needed (e.g. order confirmations).",
    alreadyTitle: "Already unsubscribed",
    alreadyBody: "This email address is already off our mailing list.",
    invalidTitle: "Invalid link",
    invalidBody: "This link is invalid or broken. Please try again from your latest email.",
    notFoundTitle: "Email not found",
    notFoundBody:
      "We couldn't find this address in our list. If you still receive emails, please contact us directly.",
    resubscribeHint: "Changed your mind? You can sign up again using the form on our website.",
    backHome: "Back to home",
  },
  blackFriday: {
    eyebrow: "Black Friday 27-30 November",
    title: "Holidays without the extra kilos",
    subtitle:
      "The biggest discounts of the year on the menus and programmes - only until 30 November, 23:59.",
    includedLabel: "What you get",
    wasLabel: "instead of",
    deadlineLabel: "Offers valid until",
    countdownLabel: "Until the offers end",
    countdownUnits: ["days", "hours", "minutes", "seconds"],
    bundlesTitle: "Bundles",
    bundlesText: "Several programmes and guides together, for less than buying them one by one.",
    offersTitle: "Discounts",
    offersText: "The price you see is the price you pay at checkout.",
    savingsLabel: "you save",
    separatelyLabel: "Separately",
    buyCta: "Buy at the discount",
    bundleCta: "Get the bundle",
    detailsLink: "See more",
    comingSoonText: "Black Friday is coming soon. Check back a little later.",
    emptyText: "The offers are being prepared. Check back very soon.",
    guaranteeTitle: "The “21 days” guarantee",
    guaranteeText:
      "Follow the menu for 7 days. If you don't feel more energy and fewer cravings, write to me and I'll refund you.",
    earlyAccessEyebrow: "Early access",
    earlyAccessTitle: "See the offers one evening earlier",
    earlyAccessText:
      "Join the list and you'll get the discounts on the evening of 26.11, before everyone else. I'll also send you a 2-day colourful holiday menu right away.",
    earlyAccessCta: "Join the early access list",
    endedText:
      "Black Friday is over and prices are back to normal. Thank you to everyone who joined! Write to me if you have a question about the programs.",
    faqTitle: "Frequently asked questions",
    faq: [
      {
        q: "I don't have time to cook.",
        a: "The “21 days” recipes take up to 20 minutes, and most can be cooked ahead for 2 days.",
      },
      {
        q: "I've tried everything and nothing works.",
        a: "There are no forbidden foods and no calorie counting here. You learn how to eat, not how to starve.",
      },
      {
        q: "What if I don't like it?",
        a: "You have 7 days. Write to me and I'll refund you.",
      },
    ],
    popup: {
      eyebrow: "Black Friday",
      title: "The biggest discounts of the year",
      text: "Menus, programmes and guides for less. When the timer hits zero, prices go back to normal.",
      countdownLabel: "Ends in",
      cta: "See all offers",
      dismiss: "Not now",
      close: "Close",
    },
    bar: {
      defaultText: "Black Friday: the biggest discounts of the year",
      cta: "See the offers",
      endsIn: "Ends in",
      startsIn: "Starts in",
      units: ["d", "h", "m", "s"],
    },
  },
  santa: {
    eyebrow: "A gift from Santa",
    text: "The sleigh passed by and left this price for you.",
    instead: "instead of",
    timerLabel: "Your price is held for",
    note: "Valid for {minutes} minutes from when you opened the gift.",
    buy: "Take the gift",
    minimize: "Hide",
    open: "Your gift",
    dismiss: "Remove the gift",
    giftLabel: "A gift for you",
    giftHint: "Tap to open it",
    openGift: "Open the gift",
  },
  christmasPage: {
    perks: [
      "Recipes for the whole family",
      "How not to gain over the holidays",
      "No calorie counting",
      "No going hungry",
    ],
    portraitAlt: "Vessie Nay, holistic dietitian",
    upTo: "up to",
    letterGreeting: "Dear friend,",
    letterParagraphs: [
      "Over the holidays the table is full and temptation is everywhere. You don't have to go hungry to keep the weight off.",
      "That's why my programs and guides are at Christmas prices. Inside are recipes for the whole family, and you'll learn what to put on your plate between Christmas and New Year so you feel full and at ease.",
    ],
    letterClosing: "Merry Christmas!",
    letterSignature: "Vessie",
    letterRole: "Holistic dietitian",
    resultsTitle: "What my clients achieved",
    resultsNote: "Results depend on your starting point and how consistent you are.",
    sealNumber: "7",
    sealUnit: "days",
    sealRing: "money-back guarantee",
    finalTitle: "The holidays fly by.",
    finalAccent: "Don't let the scale notice.",
  },
  christmas: {
    eyebrow: "Christmas prices",
    title: "The holidays are coming.",
    titleAccent: "Without the extra kilos.",
    subtitle:
      "My programs and guides are at Christmas prices. Inside are recipes, and you'll learn how not to gain weight between Christmas and New Year.",
    includedLabel: "What you get",
    wasLabel: "instead of",
    deadlineLabel: "Christmas prices end",
    countdownLabel: "Christmas prices end in",
    countdownUnits: ["days", "hours", "minutes", "seconds"],
    bundlesTitle: "Christmas bundles",
    bundlesText: "Programs and guides together, for less than buying them separately.",
    offersTitle: "Christmas discounts",
    offersText: "The price here is the same one you'll see at checkout.",
    savingsLabel: "you save",
    separatelyLabel: "Separately",
    buyCta: "Buy at the Christmas price",
    bundleCta: "Get the bundle",
    detailsLink: "See more",
    comingSoonText: "The Christmas offers are still being put together. Check back shortly.",
    emptyText: "The offers are being prepared. Check back very soon.",
    guaranteeTitle: "The 21-day program guarantee",
    guaranteeText: "Follow the menu for 7 days. If you don't feel more energy and fewer cravings, write to me and I'll refund you.",
    earlyAccessEyebrow: "Early access",
    earlyAccessTitle: "See the Christmas offers before everyone else",
    earlyAccessText: "Join the list and you'll get the Christmas prices before everyone else.",
    earlyAccessCta: "Sign me up",
    endedText:
      "Christmas prices have ended. Thank you for being with me this year! If you have a question about the programs, write to me.",
    faqTitle: "Frequently asked questions",
    faq: [
      {
        q: "I don't have time to cook, especially over the holidays.",
        a: "Recipes in the 21-day program take up to 20 minutes, and most can be cooked two days ahead.",
      },
      {
        q: "I've tried everything and nothing works.",
        a: "There are no forbidden foods and you don't count calories. You learn what to put on your plate so you stay full.",
      },
      {
        q: "What if I don't like it?",
        a: "You have 7 days. Write to me and I'll refund you.",
      },
    ],
    popup: {
      eyebrow: "Christmas prices",
      title: "The Christmas discounts are on",
      text: "My programs and guides are at Christmas prices until the timer hits zero. Then prices go back up.",
      countdownLabel: "Ends in",
      cta: "See the Christmas offers",
      dismiss: "Not now",
      close: "Close",
    },
    bar: {
      defaultText: "Christmas prices on programs and guides",
      cta: "See the offers",
      endsIn: "Ends in",
      startsIn: "Starts in",
      units: ["d", "h", "m", "s"],
    },
  },
};
