/* Seatwise settings.
   The price (₹499) is NOT set here: it is fixed on the server in lib/core.js.
   Everything here is public (it is visible to anyone who views the site). Never put a secret key here. */
window.SEATWISE_CONFIG = {
  // Your Google "Web" OAuth client ID (public).
  GOOGLE_CLIENT_ID: '437007721003-i8csj3qirbjbgp7d0kjfiso3mevi70q2.apps.googleusercontent.com',

  // Where the server lives (same website).
  API_BASE: '/api',

  // Shown on the Contact page and in policies.
  CONTACT_EMAIL: 'seatwise01@gmail.com',

  // false = stop showing the struck-through ₹999 (see LAUNCH_CHECKLIST.md before launch).
  SHOW_REFERENCE_PRICE: true,

  // FILL THESE IN BEFORE LAUNCH. Indian e-commerce rules require them to be shown. They appear in the legal pages.
  BUSINESS: {
    LEGAL_NAME: '',                    // your registered business name (or your own full name)
    ADDRESS: '',                       // full postal address, with PIN code
    CITY: '',                          // city whose courts apply, e.g. the city of your address
    PHONE: '',                         // customer care number
    GRIEVANCE_OFFICER_NAME: '',        // a real person (can be you)
    GRIEVANCE_OFFICER_DESIGNATION: '', // e.g. 'Founder'
    GSTIN: ''                          // leave empty if you are not GST registered
  }
};
