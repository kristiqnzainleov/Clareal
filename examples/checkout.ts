export async function checkout(cart: Cart, user: User) {
  const total = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
  if (!cart.items.length) return null;
  const payment = await pay(user.cardId, total);
  if (payment.status !== "ok") throw new PaymentError(payment.reason);
  return saveOrder(user.id, cart.items, payment.id);
}
