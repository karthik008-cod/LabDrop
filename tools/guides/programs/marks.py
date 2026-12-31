def grade(average):
    if average >= 90:
        return "A"
    if average >= 75:
        return "B"
    if average >= 50:
        return "C"
    return "Fail"


students = {
    "Asha": [92, 88, 95],
    "Ravi": [78, 74, 81],
    "Meena": [45, 52, 40],
}

print(f"{'Name':<8}{'Total':>6}{'Average':>9}  Grade")
for name, marks in students.items():
    average = sum(marks) / len(marks)
    print(f"{name:<8}{sum(marks):>6}{average:>9.2f}  {grade(average)}")
