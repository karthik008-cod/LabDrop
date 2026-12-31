class InsufficientFundsException extends Exception {
    InsufficientFundsException(double shortBy) {
        super(String.format("Short by %.2f", shortBy));
    }
}

class Account {
    private double balance;              // only this class can change it

    Account(double openingBalance) { balance = openingBalance; }

    void withdraw(double amount) throws InsufficientFundsException {
        if (amount > balance) throw new InsufficientFundsException(amount - balance);
        balance -= amount;
    }

    double getBalance() { return balance; }
}

public class BankDemo {
    public static void main(String[] args) {
        Account account = new Account(1000);
        double[] requests = { 400, 900 };

        for (double amount : requests) {
            try {
                account.withdraw(amount);
                System.out.printf("Withdrew %.2f%n", amount);
            } catch (InsufficientFundsException e) {
                System.out.println("Declined: " + e.getMessage());
            } finally {
                System.out.printf("Balance is %.2f%n", account.getBalance());
            }
        }
    }
}
