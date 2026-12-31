numbers = [4, 7, 4, 1, 9, 7, 2]

unique = list(dict.fromkeys(numbers))        # keeps the original order
even_squares = [n * n for n in unique if n % 2 == 0]
second_largest = sorted(unique)[-2]

print("Numbers        :", numbers)
print("Unique         :", unique)
print("Even squares   :", even_squares)
print("Second largest :", second_largest)
