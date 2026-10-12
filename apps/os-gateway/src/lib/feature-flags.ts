// Jayeone OS Feature Flags
// Toggle features on/off from one place. Build now, activate later.
// Set to `true` to show the feature to users, `false` to hide it.

export const FEATURE_FLAGS = {
    // --- Active from Day 1 ---
    login: true,   // Phone OTP + Google Sign-In
    orderHistory: true,   // Past orders in /account
    wishlist: true,   // ♥ heart button on product cards
    cartPersistence: true,   // Cart survives page refresh
    soldOutState: true,   // "Sold Out" badge when stock = 0
    minimumOrder: true,   // Minimum ₹100 order enforced
    deliveryAddress: true,   // Collect address at checkout
    orderConfirmation: true,   // Show "Order Placed!" screen

    // --- Hidden until 50+ customers ---
    productReviews: false,  // ⭐ star ratings + review text
    recentlyViewed: false,  // "You recently looked at..." section
    neighbourhoodKitchen: false,  // Customer recipe community
    referralSystem: false,  // Experiential referral milestones
    loyaltyPoints: false,  // Points per purchase/review/recipe
    refundBalance: false, // Account refund balance
    customerBounties: false,  // NLP demand prediction form

    // --- Admin Features ---
    adminAuth: true,   // Password-protect /admin
    incomingOrders: true,   // Show orders list in admin dashboard
    editProducts: true,   // Edit/delete/sold-out products
    farmerOrderAlerts: true,   // WhatsApp alert to farmer on new order

    // --- Phase 2: Family Nutrition Advisor ---
    familyNutritionAdvisor: false,  // 🏠 "Your family needs..." cart recommendations
    nutritionGapAlerts: false,  // ⚠️ "Add Spinach to fix Iron gap" in cart
    weeklyHealthScore: false,  // 📊 Track family nutrition over weeks
    smartCropPlanning: false,  // 🌱 Tell farmers what to plant based on demand
    familyOnboarding: false,  // 👨‍👩‍👧‍👦 "How many people in your home?" setup

    // --- Phase 3: Legal Compliance ---
    TCS_REMITTANCE_ENABLED: process.env.ENABLE_TCS === 'true',
} as const;

// Minimum order value in INR
// Phase 0a: integer paise — ₹100 minimum = 10000p. Cart totals flow from
// products.price_per_unit (paise), so this bound compares like with like.
export const MIN_ORDER_AMOUNT = 10000;

// Farmer/support contact for WhatsApp.
// Truth Pass: NO fake placeholder number. When the env var is unset this is
// null and every WhatsApp surface renders an honest "coming soon" state
// instead of a dead link to a random number. Owner sets
// NEXT_PUBLIC_FARMER_WHATSAPP (E.164, e.g. 91XXXXXXXXXX) when ready.
export const FARMER_WHATSAPP: string | null = process.env.NEXT_PUBLIC_FARMER_WHATSAPP || null;
