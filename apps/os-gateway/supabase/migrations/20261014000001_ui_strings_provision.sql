-- 20261014000001_ui_strings_provision.sql
-- Batch 3 (r139/r140 consensus): provision public.ui_strings + bilingual seeds.
-- Drafted by r146 B3-Panel (1-c); chair edit: farmer-app-visible advice strings
-- seed te='' (route falls back row[lang] || row.en -> English) instead of a
-- TODO marker, so nothing unreviewed ever reaches a farmer's screen; the QA
-- debt marker lives in context_notes and in the G-C gate query.
--
-- REPLAY SEMANTICS (B3-Panel step-back ruling):
--   * 20260814000001_ui_strings.sql exists in-repo but was never applied on live
--     (r144/r146: to_regclass NULL, /api/ui-strings returns hollow {}). This file
--     is fully self-contained and idempotent: it may run BEFORE or AFTER that file
--     (CREATE TABLE IF NOT EXISTS / DROP-CREATE policy / ON CONFLICT seeds).
--   * Seeds are ON CONFLICT (string_key) DO NOTHING so re-runs never clobber
--     later curated edits (owner/QA Telugu fixes).
--   * te column is NOT NULL by the 20260814000001 shape. Untranslated rows use
--     te='' (safe English fallback via the route's row[lang] || row.en) for
--     farmer-app-consumed keys, and the literal 'TODO-Telugu' only for gateway
--     store/track keys that NO code reads from this table yet (inert until the
--     Batch-3 gateway i18n wiring lands — which is gated on G-C QA).
--   * PILOT GATE G-C: SELECT count(*) FROM ui_strings WHERE te IN ('', 'TODO-Telugu')
--     OR te IS NULL; must be 0 before pilot (and before gateway wiring).
-- Consumers: farmer app i18next SupabaseBackend (GET /api/ui-strings?lang=te),
--   gateway store/track pages (Batch-3 wiring pending), gateway cart DICTIONARY
--   (migrated here for consolidation).
-- Telugu/Hindi values are repo-native (teluguShellStrings / hindiShellStrings /
-- OrdersScreen inline defaults / gateway DICTIONARY) wherever they exist — zero
-- invented translations for domain-critical strings; common UI words translated.
-- hi is seeded ONLY where repo-native Hindi exists.

CREATE TABLE IF NOT EXISTS public.ui_strings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    string_key TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL DEFAULT 'common',
    en TEXT NOT NULL,
    te TEXT NOT NULL,
    hi TEXT,
    ta TEXT,
    kn TEXT,
    context_notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ui_strings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ui_strings" ON public.ui_strings;
CREATE POLICY "Public read ui_strings" ON public.ui_strings
    FOR SELECT USING (true);

INSERT INTO public.ui_strings (string_key, category, en, te, hi, context_notes) VALUES
-- ── farmer app: shell (values verbatim from src/i18n/index.ts) ──
('common.ok','common','OK','సరే','ठीक है',NULL),
('common.cancel','common','Cancel','రద్దు చేయి','रद्द करें',NULL),
('common.loading','common','Loading...','లోడ్ అవుతోంది...','लोड हो रहा है...',NULL),
('common.retry','common','Retry','మళ్ళీ ప్రయత్నించండి','पुनः प्रयास करें',NULL),
('common.online','common','Online','ఆన్‌లైన్','ऑनलाइन',NULL),
('common.offline','common','Offline','ఆఫ్‌లైన్','ऑफ़लाइन','HomeScreen uses a longer en default "Offline Mode — Changes will sync when connected"; App.tsx uses ఆఫ్‌లైన్. Unify in Batch-3 code pass.'),
('common.back','common','Back','వెనుకకు','पीछे',NULL),
('common.soon','common','soon','త్వరలో','शीघ्र',NULL),
('common.offline_queue','common','OFFLINE QUEUE','ఆఫ్‌లైన్ వరుస','ऑफ़लाइन कतार',NULL),
('common.sync_now','common','Sync Now','వెంటనే సింక్ చేయండి','अभी सिंक करें',NULL),
('common.dismiss','common','Dismiss','రద్దు చేయి','खारिज करें','Repo shell maps dismiss==cancel Telugu; intentional.'),
('common.helpful','common','Helpful','సహాయకరం',NULL,'ResultPanel aria-label; not in shell dict.'),
('common.not_helpful','common','Not Helpful','సహాయకరం కాదు',NULL,'ResultPanel aria-label; not in shell dict.'),
('app.title','app','Jayeon Farm','జయోన్ ఫామ్','जायोन फार्म','Note జయోన్ vs జయన్ transliteration drift vs home.title — Telugu QA to unify.'),
('home.title','app','Jayeon OS','జయన్ ఓఎస్','जायोन ओएस',NULL),
('settings.language','settings','Language','భాష','भाषा',NULL),
('auth.login','auth','Login','లాగిన్','लॉग इन',NULL),
('auth.logout','auth','Logout','లాగౌట్','लॉग आउट',NULL),
('nav.home','nav','Home','హోమ్','होम',NULL),
('nav.tools','nav','Farm Tools','పనిముట్లు','उपकरण','FarmToolsScreen en default is "Farm Tools"; shell had "Tools".'),
('nav.profile','nav','Profile','ప్రొఫైల్','प्रोफ़ाइल',NULL),
('nav.scan','nav','Scan','స్కాన్','स्कैन',NULL),
('nav.golive','nav','Live','లైవ్','लाइव',NULL),
('nav.orders','nav','Orders','ఆర్డర్లు',NULL,'App.tsx BottomNav; missing from shell dict — the only nav key with no bundled fallback.'),
('hud.target_sector','hud','Target Sector','లక్ష్య విభాగం','लक्षित क्षेत्र',NULL),
('hud.crop_placeholder','hud','Type crop name...','పంట పేరు నమోదు చేయండి...','फसल का नाम लिखें...',NULL),
('hud.ppe_status','hud','PPE Status','రక్షణ స్థితి (PPE)','सुरक्षा स्थिति (PPE)',NULL),
('hud.no_ppe','hud','No PPE','రక్షణ లేదు (No PPE)','कोई सुरक्षा नहीं',NULL),
('hud.basic_gloves','hud','Basic Gloves','చేతి తొడుగులు (Gloves)','दस्ताने (Gloves)',NULL),
('hud.mask_gloves','hud','Mask + Gloves','మాస్క్ + గ్లవ్స్','मास्क + दस्ताने',NULL),
('hud.full_suit','hud','Full Safety Suit','పూర్తి రక్షణ సూట్','पूर्ण सुरक्षा सूट',NULL),
('hud.mode_diagnostic','hud','Diagnostic','వ్యాధి నిర్ధారణ','रोग निदान',NULL),
('hud.mode_sell','hud','Sell','మార్కెట్ విక్రయం','बाज़ार में बेचें',NULL),
('harvest.harvest_day','harvest','Harvest Day','కోత దినం','कटाई का दिन',NULL),
('harvest.prep_day','harvest','Prep Day','తయారీ దినం','तैयारी का दिन',NULL),
('payment.setup_title','payment','Payment Setup','చెల్లింపుల అమరిక','भुगतान सेटअप',NULL),
('payment.save_and_lock','payment','SAVE & LOCK VERIFIED ACCOUNT','ధృవీకరించిన ఖాతాను భద్రపరచండి','सत्यापित खाता सुरक्षित करें',NULL),
('payment.otp_required','payment','Requires SMS OTP / Auth Guard','SMS OTP రక్షణ అవసరం','SMS OTP प्रमाणीकरण आवश्यक है',NULL),
('payment.cooling_off_notice','payment','Locked accounts cannot be changed without 24-hr cooling-off','లాక్ చేసిన ఖాతాలను 24 గంటల వ్యవధి లేకుండా మార్చలేరు','लॉक किए गए खाते 24 घंटों के कूलिंग-ऑफ के बिना नहीं बदले जा सकते','Money-lane adjacent copy — do not reword without re-audit.'),
('result.diagnosis','result','Diagnosis','వ్యాధి నిర్ధారణ','रोग निदान',NULL),
('result.remedy','result','Remedy','నివారణ చర్య','उपचार और उपाय',NULL),
('result.approved_protocol','result','Approved Protocol','ఆమోదించబడిన విధానం','स्वीकृत प्रोटोकॉल',NULL),
('result.acoustic_story','result','Acoustic Trust Story','ధ్వని విశ్వసనీయత నివేదిక','ध्वन्यात्मक सत्यापन कहानी',NULL),
('result.market_verification','result','Market Verification','మార్కెట్ ధృవీకరణ','बाज़ार सत्यापन',NULL),
('result.verified_for_sale','result','VERIFIED FOR SALE','విక్రయానికి ఆమోదించబడింది','बिक्री के लिए स्वीकृत',NULL),
('result.unverified','result','UNVERIFIED','ధృవీకరించబడలేదు','असत्यापित',NULL),
('result.recovery_journey','result','Recovery Journey','నాణ్యత మెరుగుదల ప్రయాణం','गुणवत्ता सुधार कदम',NULL),
('result.feedback_prompt','result','Was this analysis helpful?','ఈ విశ్లేషణ మీకు ఉపయోగపడిందా?','क्या यह विश्लेषण मददगार था?',NULL),
('result.review','result','Review','సమీక్ష',NULL,'ResultPanel; not in shell dict.'),
('result.grade','result','GRADE','గ్రేడ్',NULL,'Prefixes market_grade value.'),
('result.grade_c_advice','result','Action: Your crop is safe but below premium grade. Apply local organic supplements to improve quality for higher tier pricing.','','','DOMAIN-CRITICAL agronomy advice — chair edit: te seeded EMPTY so the route falls back to English; human Telugu review (G-C) required before pilot.'),
('result.recovery_default','result','Action: Follow the approved protocol and re-scan in 72 hours to unlock marketplace verification.','','','DOMAIN-CRITICAL agronomy advice — chair edit: te seeded EMPTY so the route falls back to English; human Telugu review (G-C) required before pilot.'),
('lang.te','lang','Te','తె','ते',NULL),
('lang.hi','lang','Hi','హి','हि',NULL),
('lang.kn','lang','Kn','కన','कन्नड़',NULL),
('lang.ta','lang','Ta','తమి','तमिल',NULL),
('lang.mr','lang','Mr','మ','म',NULL),
('lang.gu','lang','Gu','గు','गु',NULL),
('lang.pa','lang','Pa','పం','पं',NULL),
('lang.bn','lang','Bn','బ','ब',NULL),
('greeting.hello','common','Hello','నమస్కారం','नमस्ते',NULL),
-- ── farmer app: OrdersScreen (te verbatim from inline t() defaults) ──
('orders.title','orders','My Orders','నా ఆర్డర్లు',NULL,NULL),
('orders.subtitle','orders','Orders containing your crops','మీ పంటతో కూడిన ఆర్డర్లు',NULL,NULL),
('orders.refresh','orders','Refresh','రిఫ్రెష్',NULL,NULL),
('orders.sessionExpiredTitle','orders','Session expired','సెషన్ గడువు ముగింది',NULL,NULL),
('orders.sessionExpiredBody','orders','Please log out and log in again (button above).','దయచేసి లాగ్ అవుట్ చేసి మళ్లీ లాగిన్ అవ్వండి (పైన ఉన్న బటన్).',NULL,NULL),
('orders.errorTitle','orders','Could not load orders','ఆర్డర్లు లోడ్ కాలేదు',NULL,NULL),
('orders.tryAgain','orders','Try again','మళ్లీ ప్రయత్నించండి',NULL,NULL),
('orders.emptyTitle','orders','No orders yet','ఇంకా ఆర్డర్లు లేవు',NULL,NULL),
('orders.emptyBody','orders','When customers order your crops, orders will appear here.','కస్టమర్లు మీ పంట ఆర్డర్ చేసినప్పుడు, ఆర్డర్లు ఇక్కడ కనిపిస్తాయి.',NULL,NULL),
('orders.yourItems','orders','Your produce value','మీ పంట విలువ',NULL,'title attr on rupee figure (farmer subtotal, r133 Panel-F).'),
-- ── order/payment status labels (G-E: replaces raw enum + PAYMENT_STATUS_LABELS) ──
('order.status.pending_harvest','status','Preparing Harvest','కోత సిద్ధమవుతోంది',NULL,'Track page wording; OrdersScreen shows raw enum today.'),
('order.status.in_verification','status','In Verification','ధృవీకరణలో ఉంది',NULL,'Missing from track STATUS_CONFIG entirely — Batch-3 code fix.'),
('order.status.harvested','status','Harvested','కోత పూర్తయింది',NULL,NULL),
('order.status.out_for_delivery','status','Out for Delivery','డెలివరీకి బయలుదేరింది',NULL,NULL),
('order.status.completed','status','Completed','పూర్తయింది',NULL,NULL),
('order.status.cancelled','status','Cancelled','రద్దు చేయబడింది',NULL,NULL),
('payment.status.pending','status','Payment Pending','చెల్లింపు పెండింగ్‌లో ఉంది',NULL,'Mirror of shared-logic PAYMENT_STATUS_LABELS.'),
('payment.status.paid','status','Paid Online','ఆన్‌లైన్ చెల్లించబడింది',NULL,NULL),
('payment.status.failed','status','Payment Failed','చెల్లింపు విఫలమైంది',NULL,NULL),
('payment.status.refunded','status','Refunded','రీఫండ్ అయింది',NULL,NULL),
('payment.status.refund_initiated','status','Refund Being Processed','రీఫండ్ ప్రాసెస్ అవుతోంది',NULL,NULL),
('payment.status.cod_pending','status','Pay on Harvest','కోత సమయంలో చెల్లించండి',NULL,'COD lane label — money-adjacent.'),
('payment.status.cod_paid','status','Cash Collected','నగదు వసూలైంది',NULL,'COD lane label — money-adjacent.'),
-- ── gateway store page (apps/os-gateway/src/app/store/*) — INERT until Batch-3 wiring ──
('store.brand','store','Jayeone Farms','జయోన్ ఫార్మ్స్',NULL,'Brand name transliteration.'),
('store.fresh_from_all_farms','store','Fresh From All Farms','TODO-Telugu',NULL,'Marketing tone — human review. Gateway does not read ui_strings yet (inert seed).'),
('store.empty_title','store','The Market is Getting Ready','మార్కెట్ సిద్ధమవుతోంది',NULL,NULL),
('store.empty_body','store','Our farmers are currently harvesting. Verified produce will appear here soon.','TODO-Telugu',NULL,'Truth-Pass empty state — human review. Inert until Batch-3 wiring.'),
('store.search_placeholder','store','Search vegetables, fruits, spices...','కూరగాయలు, పండ్లు, మసాలాలు వెతకండి...',NULL,'Telugu product search entry point.'),
('store.hot_weather_title','store','Hot Weather Advisory','వేడి వాతావరణ హెచ్చరిక',NULL,NULL),
('store.hot_weather_body','store','Severe heat is stressing fresh supply in our region. Sun-dried staples (which store well in this weather) are listed first today to support the farms hit hardest.','TODO-Telugu',NULL,'Advisory prose — human review. Inert until Batch-3 wiring.'),
('store.load_error','store','Could not load products right now.','ప్రొడక్ట్‌లు ఇప్పుడు లోడ్ కాలేవు.',NULL,NULL),
('store.try_again','store','Try Again','మళ్లీ ప్రయత్నించండి',NULL,NULL),
('store.nothing_in_category','store','Nothing in {category} right now.','TODO-Telugu',NULL,'Parameterized; gateway must interpolate {category} like i18next. Inert until wiring.'),
('store.category_empty_body','store','Our farmers list new crops as they harvest — check the other categories or come back soon.','TODO-Telugu',NULL,'Human review. Inert until wiring.'),
('store.no_match','store','No products match "{query}".','TODO-Telugu',NULL,'Parameterized. Inert until wiring.'),
('store.no_match_hint','store','Try a Telugu or simpler name (e.g. "tomato" instead of a dish name).','TODO-Telugu',NULL,'Human review. Inert until wiring.'),
('store.market_empty','store','The market is getting ready.','మార్కెట్ సిద్ధమవుతోంది',NULL,NULL),
('store.show_everything','store','Show Everything','అన్నీ చూపించు',NULL,NULL),
('store.load_more','store','Load More Products','మరిన్ని ప్రొడక్ట్‌లు చూపించు',NULL,NULL),
-- ── categories (PRODUCT_CATEGORIES, apps/os-gateway/src/lib/nutrition-db.ts) ──
('category.all','category','All','అన్నీ',NULL,'Sentinel value sent to API as "All" — do NOT translate the API value, display only.'),
('category.vegetables','category','Vegetables','కూరగాయలు',NULL,'API value "Vegetables" — display-only translation.'),
('category.fruits','category','Fruits','పండ్లు',NULL,'API value "Fruits".'),
('category.groceries','category','Groceries','కిరాణా సామగ్రి',NULL,'API value "Groceries".'),
('category.masala_spices','category','Masala & Spices','మసాలా & సుగంధ ద్రవ్యాలు',NULL,'API value "Masala & Spices".'),
('category.pickles_preserves','category','Pickles & Preserves','ఊరగాయలు & నిల్వలు',NULL,'API value "Pickles & Preserves".'),
('category.jaggery_sweets','category','Jaggery & Sweets','బెల్లం & తీపి వస్తువులు',NULL,'API value "Jaggery & Sweets".'),
('category.oils_soaps','category','Oils & Soaps','నూనెలు & సబ్బులు',NULL,'API value "Oils & Soaps".'),
('category.dried_powdered','category','Dried & Powdered','ఎండిన & పొడి',NULL,'API value "Dried & Powdered"; heat-resilience sort keys off the English word "dried" — keep code in sync.'),
('category.snacks','category','Snacks','స్నాక్స్',NULL,'API value "Snacks".'),
-- ── track order page (apps/os-gateway/src/app/track/track-client.tsx) — INERT until wiring ──
('track.title','track','Track Your Order','మీ ఆర్డర్ ట్రాక్ చేయండి',NULL,NULL),
('track.back_to_store','track','Store','స్టోర్',NULL,NULL),
('track.live_status','track','Live Order Status','లైవ్ ఆర్డర్ స్థితి',NULL,NULL),
('track.hero_title','track','Where''s my order?','నా ఆర్డర్ ఎక్కడ ఉంది?',NULL,NULL),
('track.hero_body','track','Enter the phone number you ordered with.','మీరు ఆర్డర్ చేసిన ఫోన్ నంబర్ నమోదు చేయండి',NULL,NULL),
('track.invalid_phone','track','Enter a valid 10-digit phone number','సరైన 10 అంకెల ఫోన్ నంబర్ నమోదు చేయండి',NULL,NULL),
('track.looking_up','track','Looking up...','వెతుకుతోంది...',NULL,NULL),
('track.track_orders','track','Track Orders','ఆర్డర్‌లను ట్రాక్ చేయండి',NULL,NULL),
('track.no_orders','track','No orders found for this number.','ఈ నంబర్‌కు ఆర్డర్లు కనబడలేదు',NULL,NULL),
('track.no_orders_hint','track','Double-check the phone used at checkout.','చెక్అవుట్‌లో ఉపయోగించిన ఫోన్ నంబర్ మళ్లీ సరిచూడండి',NULL,NULL),
('track.shop_now','track','Shop Now','ఇప్పుడే కొనండి',NULL,NULL),
('track.orders_found','track','{count} orders found','{count} ఆర్డర్లు కనబడ్డాయి',NULL,'Parameterized; Telugu needs no plural inflection with numerals.'),
('track.order_label','track','Order','ఆర్డర్',NULL,NULL),
('track.total','track','Total','మొత్తం',NULL,NULL),
('track.pay_on_delivery','track','Pay on Delivery','డెలివరీ సమయంలో చెల్లించండి',NULL,'Track wording; farmer-side equivalent is payment.status.cod_pending.'),
('track.online_paid','track','Online Paid','ఆన్‌లైన్ చెల్లించబడింది',NULL,NULL),
('track.receipt','track','Receipt','రశీదు',NULL,NULL),
('track.whatsapp_soon','track','Questions? WhatsApp support is coming soon.','ప్రశ్నలు? వాట్సాప్ సపోర్ట్ త్వరలో వస్తుంది',NULL,'Shown only while FARMER_WHATSAPP unset.'),
('track.status.pending_harvest','status','Preparing Harvest','కోత సిద్ధమవుతోంది',NULL,NULL),
('track.status.harvested','status','Harvested','కోత పూర్తయింది',NULL,NULL),
('track.status.out_for_delivery','status','Out for Delivery','డెలివరీకి బయలుదేరింది',NULL,NULL),
('track.status.completed','status','Delivered','డెలివరైంది',NULL,'Track wording "Delivered"; farmer-side order.status.completed = "Completed".'),
('track.status.cancelled','status','Cancelled','రద్దు చేయబడింది',NULL,NULL),
('track.timeline.order_received','track','Order Received','ఆర్డర్ అందింది',NULL,NULL),
('track.timeline.harvested','track','Harvested','కోత పూర్తయింది',NULL,NULL),
('track.timeline.on_the_way','track','On the Way','వచ్చే దారిలో ఉంది',NULL,NULL),
('track.timeline.delivered','track','Delivered','డెలివరైంది',NULL,NULL),
-- ── cart (migrated from gateway lib/i18n.ts DICTIONARY — te/hi verbatim) ──
('cart.min_order_voice','cart','Minimum order is ₹{{amount}}.','కనీస ఆర్డర్ ₹{{amount}}. (Minimum order is ₹{{amount}}.)','न्यूनतम ऑर्डर ₹{{amount}} है। (Minimum order is ₹{{amount}}.)','Repo-native bilingual pattern: Telugu + English echo for voice cart.'),
('cart.min_order_warning','cart','🛒 Minimum order ₹{{amount}} — add ₹{{diff}} more to check out.','🛒 కనీస ఆర్డర్ ₹{{amount}} — ఇంకా ₹{{diff}} జోడించి చెక్ చేయండి.','🛒 न्यूनतम ऑर्डर ₹{{amount}} — चेकआउट के लिए ₹{{diff}} और जोड़ें।','{{param}} interpolation; i18next-compatible.')
ON CONFLICT (string_key) DO NOTHING;
