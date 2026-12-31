import os
import tempfile

path = os.path.join(tempfile.gettempdir(), "readings.txt")

with open(path, "w") as file:
    file.write("12.5\n13.1\nerror\n12.9\n")

readings = []
with open(path) as file:
    for number, line in enumerate(file, start=1):
        try:
            readings.append(float(line))
        except ValueError:
            print(f"Line {number} skipped: {line.strip()!r} is not a number")

print("Readings :", readings)
print(f"Average  : {sum(readings) / len(readings):.2f}")
os.remove(path)
