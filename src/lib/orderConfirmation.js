// The message emailed when a store order is marked "confirmed". The greeting and the association's
// sign-off are added by buildReplyEmail (src/lib/adminReply.js).
export const orderConfirmation = order => ({
  subject: `Your MOBA order ${order.ref} is confirmed`,
  message: 'Thank you for supporting MOBA!\n\nWe’re processing your order. Our team will be in touch shortly to arrange delivery.',
})
