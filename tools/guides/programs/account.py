class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("Deposit must be positive")
        self.balance += amount

    def withdraw(self, amount):
        if amount > self.balance:
            raise ValueError("Insufficient balance")
        self.balance -= amount


class SavingsAccount(Account):
    def __init__(self, owner, balance=0, rate=4):
        super().__init__(owner, balance)
        self.rate = rate

    def add_interest(self):
        self.balance += self.balance * self.rate / 100


account = SavingsAccount("Asha", 1000)
account.deposit(500)
account.add_interest()
print(f"{account.owner}: {account.balance:.2f}")

try:
    account.withdraw(5000)
except ValueError as error:
    print("Error:", error)
