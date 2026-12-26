/* The five legal and support pages. Business details come from config.js. Public text only. */
window.SEATWISE_PAGES = function (ctx) {
  'use strict';
  var B = ctx.cfg.BUSINESS || {};
  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  var MAIL = '<a href="mailto:' + ctx.email + '">' + ctx.email + '</a>';
  var NAME = B.LEGAL_NAME ? esc(B.LEGAL_NAME) : 'the operator of Seatwise';
  var TERMS = '<a href="#terms">Terms and Conditions</a>', PRIV = '<a href="#privacy">Privacy Policy</a>',
      REF = '<a href="#refunds">Cancellation and Refund Policy</a>', CONTACT = '<a href="#contact">Contact Us</a>';
  function ext(u, t){ return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + (t || u.replace('https://', '')) + '</a>'; }

  /* Business identity lines. A line appears only once it is filled in in config.js. */
  function identity(){
    var l = ['Trading name: Seatwise'];
    if (B.LEGAL_NAME) l.push('Legal name: ' + esc(B.LEGAL_NAME));
    if (B.ADDRESS) l.push('Address: ' + esc(B.ADDRESS));
    if (B.GSTIN) l.push('GSTIN: ' + esc(B.GSTIN));
    l.push('Website: ' + esc(location.host));
    l.push('Customer care email: ' + MAIL);
    if (B.PHONE) l.push('Customer care phone: ' + esc(B.PHONE));
    return '*' + l.join('|');
  }
  function officer(){
    var who = B.GRIEVANCE_OFFICER_NAME ? esc(B.GRIEVANCE_OFFICER_NAME) + (B.GRIEVANCE_OFFICER_DESIGNATION ? ', ' + esc(B.GRIEVANCE_OFFICER_DESIGNATION) : '') : 'The Grievance Officer';
    return who + ' (Grievance Officer), ' + MAIL + (B.PHONE ? ', ' + esc(B.PHONE) : '') + '. Please write "Grievance" in the subject line.';
  }
  var TIMES = 'We acknowledge a complaint within 48 hours, with a ticket number and a copy of the complaint as we recorded it, and we aim to resolve it as early as possible and in any case within one month of receiving it.';
  var ESCALATE = 'If you are not satisfied, you can contact the National Consumer Helpline (phone 1915, ' + ext('https://consumerhelpline.gov.in') + ') or approach the appropriate Consumer Commission under the Consumer Protection Act, 2019. Using our grievance process does not take away your right to do so.';

  function policy(title, sub, sections){
    return '<div class="doc"><h1>' + title + '</h1><p class="sub">' + sub + '</p>' + sections.map(function(s, i){
      return '<h2>' + (i + 1) + '. ' + s[0] + '</h2>' + s.slice(1).map(function(p){
        return p.charAt(0) === '*' ? '<ul>' + p.slice(1).split('|').map(function(li){ return '<li>' + li + '</li>'; }).join('') + '</ul>' : '<p>' + p + '</p>';
      }).join('');
    }).join('') + '<p class="upd">Last updated: ' + ctx.updated + '</p></div>';
  }

  return {
    premium: { title: 'Premium', wide: true, html: function(){ return ''; } },

    contact: { title: 'Contact', html: function(){
      return '<div class="contact"><div class="ico" aria-hidden="true">🩺</div><h1>Contact</h1><p>Questions, corrections or feedback? Write to us at the address below.</p>' +
        '<a class="mail" href="mailto:' + ctx.email + '">' + ctx.email + '</a></div>' +
        policy('Support and grievances', 'How to reach us and what to expect.', [
          ['Business identity', identity()],
          ['When we respond', 'You can email us at any time. We read and answer email on working days. ' + TIMES],
          ['Payment support', 'Send your Razorpay payment ID (or order ID), the date and amount, and the email address you signed in with. Never send a card number, CVV, UPI PIN, OTP or password. We will never ask for them.'],
          ['Technical support', 'Tell us your device and browser, what you were doing, the message you saw, and a screenshot if you can.'],
          ['Refund requests', 'Write "Refund" in the subject line and include the details listed in our ' + REF + '.'],
          ['Privacy requests', 'Write "Privacy" in the subject line, from the email address of your account, to ask for access, correction or deletion of your data or to withdraw consent. See our ' + PRIV + '.'],
          ['Grievance Officer', officer()],
          ['Escalation', ESCALATE]
        ]);
    } },

    terms: { title: 'Terms and Conditions', html: function(){ return policy('Terms and Conditions', 'Please read these terms before using Seatwise.', [
      ['Who we are', 'Seatwise is a website owned and operated by ' + NAME + ' ("Seatwise", "we", "us"). These terms are an electronic record under the Information Technology Act, 2000. By using the website you agree to them. If you do not agree, please do not use it.', identity()],
      ['The service', 'Seatwise is a digital information service for NEET PG candidates. It presents institute details (such as stipend, bond, bond penalty and beds) and summaries of past allotment ranks. It does not give admissions, counselling, legal or financial advice, and it does not book, allot or reserve any seat.'],
      ['Eligibility and account', 'Anyone may browse the free pages. To create an account or buy Premium you must be at least 18 years old, able to enter into a contract under the Indian Contract Act, 1872, and have a Google account. You sign in with Google and choose a username. One account is for one person.'],
      ['Free features', '*Search, filter and sort the institute list. Without Premium only a preview (every fifth record) is readable; the other rows are locked.|Cutoff page: closing ranks and allotted institutes for the quotas, categories and specialities you choose.|Cutoffs Ladder: closing ranks compared across specialities.'],
      ['Premium features', '*All records in the institute list.|Branch Analysis: number of Round 1 allotments per speciality below a chosen rank.|Demand: a Seatwise indicator calculated as the number of allotments divided by the closing rank, multiplied by 100.', 'Premium is a single payment, not a subscription; nothing renews or is charged automatically. Access is linked to the Google account used to buy it and continues for as long as Seatwise offers the Premium service. Data is updated from time to time; a particular future year, round or update is not promised.'],
      ['Price', 'Premium launch price: ' + ctx.price() + ', paid once, in Indian Rupees. ₹499 is the whole amount charged by us; nothing is added at checkout. The amount is fixed by our server. The launch price may change for future buyers; it never changes what you have already paid.'],
      ['Payment and activation', 'Payments are processed by Razorpay, and Razorpay\'s terms also apply. Premium is activated only after our server has confirmed with Razorpay that the exact amount was successfully received for your order. A pending, failed or cancelled payment does not activate Premium. Cancellations and refunds follow our ' + REF + '.'],
      ['Your responsibilities', '*Keep your Google account secure. Activity under your account is your responsibility.|Give accurate information, and choose a username that is lawful, not offensive and not impersonating anyone.|Tell us promptly if you think someone else is using your account.|Verify important information with the official source before acting on it.'],
      ['Permitted and prohibited use', 'You may use Seatwise for your own, personal, non-commercial research. You must not:', '*share, sell, rent or transfer your account or Premium access;|copy, republish, redistribute or sell the data, or any substantial part of it, in any form;|use bots, scrapers, crawlers or scripts to extract data, or make automated or unusually large numbers of requests;|try to get around the lock, payment or security controls, or access another person\'s account or data;|reverse engineer the service, except to the extent that applicable law allows this despite this restriction;|upload malicious code, disrupt the service, or use it for anything unlawful.'],
      ['Ownership', 'The Seatwise name, design, software, calculations, and the selection, arrangement and compiled datasets belong to Seatwise or its licensors. Source figures published by institutes and authorities remain the property of their respective owners. Buying Premium gives you a limited, personal, non-exclusive, non-transferable right to use the listed digital features. It does not give you ownership of, or any right to copy, the datasets, algorithms or other intellectual property.'],
      ['Accuracy and limitations', 'Information is compiled from published documents and past allotment data. It may contain errors, omissions or be out of date. Closing ranks, branch counts and the Demand indicator describe past data only and do not predict or guarantee any rank, seat, stipend or outcome. Seatwise is independent and is not affiliated with or endorsed by the National Board of Examinations in Medical Sciences, the National Medical Commission, the Medical Counselling Committee, any government or any institute. Always confirm details with the official notification and the institute before making a decision.'],
      ['Availability', 'We work to keep the service available, but it may be interrupted by maintenance, faults, internet problems or problems at our providers, and we may improve or change features. If we withdraw something you paid for, or it stays materially unavailable, see the ' + REF + '.'],
      ['Third-party providers', 'Sign-in is provided by Google, payments by Razorpay, hosting and storage by Cloudflare, and fonts by Google Fonts. Their own terms and privacy policies apply to their services.'],
      ['Suspension and termination', 'We may restrict, suspend or close an account that breaks these terms, is used fraudulently, or creates a security risk. Where reasonably possible we will tell you why and let you respond. You may stop using Seatwise and ask us to delete your account at any time. Closing an account does not remove rights or duties that have already arisen, including any lawful refund.'],
      ['Privacy', 'Our ' + PRIV + ' explains how we handle personal data.'],
      ['Liability', 'The service is provided with reasonable care but without any promise that it is error-free. To the extent permitted by law, we are not liable for indirect or consequential loss or for decisions made using the information, and our total liability relating to a paid purchase is limited to the amount you paid for it. Nothing in these terms limits liability that cannot lawfully be limited, or any right you have under the Consumer Protection Act, 2019 or other law.'],
      ['Indemnity', 'To the extent permitted by law, you agree to make good reasonable losses and costs that we suffer because of your deliberate misuse of the service, your breach of these terms or your violation of another person\'s rights. This does not apply to loss caused by us.'],
      ['Grievances and disputes', officer() + ' ' + TIMES, 'Please contact us first so that we can try to resolve a dispute. ' + ESCALATE],
      ['Governing law and jurisdiction', 'These terms are governed by the laws of India. Subject to your right to approach a Consumer Commission or other authority with jurisdiction under law (including where you live), courts ' + (B.CITY ? 'at ' + esc(B.CITY) : 'of competent jurisdiction in India') + ' have jurisdiction.'],
      ['Changes to these terms', 'We may update these terms. The date below shows the latest version. A change will not reduce rights you have already acquired by a purchase. If a change is significant, we will make it noticeable on the website.'],
      ['Contact', 'Questions about these terms: ' + MAIL + ' or ' + CONTACT + '.']
    ]); } },

    privacy: { title: 'Privacy Policy', html: function(){ return policy('Privacy Policy', 'What Seatwise collects, why, and what you can ask us to do.', [
      ['Who is responsible', NAME.charAt(0).toUpperCase() + NAME.slice(1) + ' decides how your personal data is used on Seatwise. We follow the Information Technology Act, 2000 and its rules, and we are aligning with the Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules, 2025, whose main duties are being brought into force in phases.', identity()],
      ['Browsing without an account', 'Your search, filter and selection choices are sent to our server so it can return the matching results. We do not store them in our database or link them to your name. Like any website, our hosting provider processes your IP address, browser and device type, the address requested and the time of the request. We keep short-lived request counts linked to IP address to stop abuse. We also record the IP address of a refused attempt to open the owner area. Fonts are loaded from Google Fonts, so Google receives your IP address and browser details when a page loads.'],
      ['Account data', '*From Google Sign-In: your Google account identifier, email address and name. We never receive your Google password, contacts, mail or files.|From you: your username, and anything you send us by email.|Premium status and the time it was activated.|Sign-in records: a scrambled (hashed) form of your sign-in token and its expiry.'],
      ['Payment data', 'We store the Razorpay order ID and payment ID, amount, currency, time, status and any refund, and a log of payment events. When checkout opens we pass your email address to Razorpay to fill in the form. Card, UPI, bank and wallet details are entered with Razorpay and are never received or stored by us. Razorpay handles them under its own privacy policy.'],
      ['Cookies and browser storage', '*One strictly necessary cookie keeps you signed in. It lasts up to 14 days and is removed when you sign out.|Your browser\'s local storage keeps your favourite specialities (Ladder) and custom list (Demand) on your device only; clearing site data removes them.|Google (when the sign-in button is shown) and Razorpay (at checkout) may set their own cookies under their own policies.', 'We use no advertising cookies and no analytics or tracking tools of our own.'],
      ['Why we use the data', '*To sign you in and provide the features you ask for.|To take and verify payments, give and restore Premium, and handle refunds.|To prevent fraud, abuse and security incidents.|To answer your messages and complaints.|To meet legal, tax and accounting duties.', 'For account data we rely on the consent you give by choosing to sign in, or on uses the law permits. You may browse the free pages without signing in.'],
      ['Sharing and processors', 'We do not sell personal data. It is handled for us, or received, only by: Cloudflare, Inc. (hosting, security and database), Google (sign-in and fonts), Razorpay (payments), and our email provider when you write to us. We may disclose data where the law requires it.'],
      ['Processing outside India', 'Cloudflare and Google operate servers in several countries, so your data may be processed outside India, subject to any restriction notified under Indian law.'],
      ['Security', 'We use encrypted connections, protected sign-in cookies, server-side permission checks, restricted owner access and request limits. No system is completely secure.'],
      ['How long we keep data', '*Account data: until you ask us to delete your account, or we no longer need it for the purposes above.|Sign-in sessions: up to 14 days.|Payment, refund and security records: for as long as tax, accounting, consumer-protection, cyber-security and other laws require, or while a dispute is open. These can remain after an account is deleted.|Emails to us: as long as needed to handle and record the matter.'],
      ['Your choices and rights', 'You may ask for a summary of your personal data and who it was shared with, ask us to correct or complete it, ask us to erase it, withdraw your consent, or nominate someone to exercise your rights if you die or become incapacitated. Email ' + MAIL + ' from your account\'s email address. We may need to confirm your identity. Withdrawing consent or deleting your account ends Premium access, and does not undo earlier lawful processing. Refund rights are not affected by a privacy request.'],
      ['Children', 'Accounts and purchases are for people aged 18 or over. We do not knowingly collect account data from anyone under 18. If you believe a child has given us data, write to us and we will delete it.'],
      ['Data breaches', 'If a personal data breach occurs, we will act to contain it and will inform affected users and the relevant authorities, including CERT-In and, when the law requires, the Data Protection Board of India, within the required time.'],
      ['Grievances', officer() + ' ' + TIMES, 'Once the relevant provisions are in force, you may also complain to the Data Protection Board of India after first using our grievance process.'],
      ['Changes to this policy', 'We will post changes here with a new date. If we want to use your data for a new purpose that needs consent, we will ask first.']
    ]); } },

    refunds: { title: 'Cancellation and Refund Policy', html: function(){ return policy('Cancellation and Refund Policy', 'For Seatwise Premium, a one-time digital purchase.', [
      ['The purchase', 'Premium launch price: ' + ctx.price() + '. It gives digital access to the Premium features listed in our ' + TERMS + '.'],
      ['Payment and confirmation', 'You pay on Razorpay\'s checkout. Our server then confirms the payment with Razorpay. When it is confirmed, the Premium page shows your verified membership and a payment receipt with the payment ID, order ID, amount and date. Razorpay may also send its own message.'],
      ['Delayed activation', 'Activation is normally immediate. If a bank or UPI app is still processing, Premium stays locked until the payment succeeds. Reload the Premium page after a few minutes, signed in with the same Google account. If money was debited and Premium has not appeared within 24 hours, write to us; we will activate it or refund you.'],
      ['Failed payments', 'A failed payment does not activate Premium and we do not receive the money. If your account was debited, the amount is normally returned automatically by your bank or payment provider within the time limits set by the Reserve Bank of India (for UPI payments to merchants, generally within five working days). Contact us or your bank if it is not.'],
      ['Cancellation', 'You may close the checkout before paying; nothing is charged. There is no cancellation fee. As Premium starts immediately on payment, a completed purchase is refunded only as described below or where the law gives you that right.'],
      ['When we refund', '*You were charged more than once for Premium (the extra payment is refunded in full).|Money was received but Premium could not be activated.|A payment was taken at the wrong amount or because of a technical fault on our side.|A payment was made without your authorisation and this is confirmed (also tell your bank at once).|The Premium features are not as described, are defective, or stay materially unavailable and we do not fix this within a reasonable time.|You bought by mistake, have not made meaningful use of Premium, and write to us within 7 days. We will consider such requests in good faith.', 'We do not ordinarily refund only because you changed your mind after using Premium, or because of an exam result or allotment outcome. Nothing here limits any right you have under the Consumer Protection Act, 2019 or other law.'],
      ['How to ask', 'Email ' + MAIL + ' with "Refund" in the subject, preferably from your account\'s email address, with:', '*the Razorpay payment ID or order ID;|the date and amount;|what went wrong, with a screenshot or bank entry if useful (hide card and account numbers).', 'Never send a CVV, PIN, OTP or password.'],
      ['Review and timelines', 'We acknowledge your request within 48 hours with a ticket number, and tell you our decision, with reasons, within 7 working days of receiving the information needed. An approved refund is started within 3 working days of approval.'],
      ['Refund method and delays', 'Refunds go back to the original payment method through Razorpay. Banks usually take about 5 to 7 working days to show a normal refund; this part is outside our control. We can give you the refund reference. A full refund removes Premium access linked to that payment; refunding only a duplicate payment does not.'],
      ['Complaints and escalation', officer() + ' ' + TIMES, ESCALATE]
    ]); } },

    shipping: { title: 'Shipping and Exchange Policy', html: function(){ return policy('Shipping and Exchange Policy', 'Delivery of Seatwise services.', [
      ['A digital service', 'Seatwise provides a digital service only. We do not sell, ship or deliver physical goods. There is no physical delivery, shipping charge, courier or return shipment.'],
      ['How access is delivered', 'Premium is delivered electronically to your account after our server has successfully verified your payment, normally straight away. Sign in with the same Google account on any supported browser to use it. Delivery depends on your internet connection and on the payment being completed.'],
      ['Exchanges', 'No physical exchange applies. Premium cannot be exchanged for another product or moved to another account.'],
      ['Access problems', 'If you have paid but cannot use a Premium feature, sign out and sign in again with the same Google account, then reload. If it still does not work, email ' + MAIL + ' with your payment ID. ' + TIMES],
      ['Refunds', 'Refunds are governed by our ' + REF + ' and by applicable law.']
    ]); } }
  };
};
