/**
 * Calculates net balances for each member in a group based on expenses and settlements.
 * Returns: { balances: { email: number }, debts: [{ from, to, amount }] }
 */
export function calculateGroupBalances(expenses, settlements, members) {
  const balances = {};
  members.forEach((m) => (balances[m] = 0));

  // Process expenses
  expenses.forEach((expense) => {
    const paidBy = expense.paid_by;
    const splits = expense.splits || {};
    const amount = expense.amount || 0;

    if (Object.keys(splits).length > 0) {
      // Use defined splits
      // First, deduct each non-payer's share from their balance
      Object.entries(splits).forEach(([email, share]) => {
        if (email !== paidBy) {
          balances[email] = (balances[email] || 0) - share;
        }
      });
      // Payer gets credit for the full amount minus their own share
      const payerShare = splits[paidBy] || 0;
      balances[paidBy] = (balances[paidBy] || 0) + (amount - payerShare);
    } else {
      // Equal split among all members
      const perPerson = amount / members.length;
      members.forEach((m) => {
        if (m === paidBy) {
          balances[m] = (balances[m] || 0) + (amount - perPerson);
        } else {
          balances[m] = (balances[m] || 0) - perPerson;
        }
      });
    }
  });

  // Process settlements
  settlements.forEach((s) => {
    if (s.confirmation_state && s.confirmation_state !== "confirmed") {
      return;
    }
    balances[s.paid_by] = (balances[s.paid_by] || 0) + s.amount;
    balances[s.paid_to] = (balances[s.paid_to] || 0) - s.amount;
  });

  // Simplify debts
  const debts = simplifyDebts(balances);

  return { balances, debts };
}

function simplifyDebts(balances) {
  const debtors = []; // people who owe money (negative balance)
  const creditors = []; // people who are owed money (positive balance)

  Object.entries(balances).forEach(([email, balance]) => {
    if (balance < -0.01) {
      debtors.push({ email, amount: Math.abs(balance) });
    } else if (balance > 0.01) {
      creditors.push({ email, amount: balance });
    }
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const debts = [];
  let i = 0, j = 0;

  while (i < debtors.length && j < creditors.length) {
    const payment = Math.min(debtors[i].amount, creditors[j].amount);
    if (payment > 0.01) {
      debts.push({
        from: debtors[i].email,
        to: creditors[j].email,
        amount: Math.round(payment * 100) / 100,
      });
    }
    debtors[i].amount -= payment;
    creditors[j].amount -= payment;
    if (debtors[i].amount < 0.01) i++;
    if (creditors[j].amount < 0.01) j++;
  }

  return debts;
}