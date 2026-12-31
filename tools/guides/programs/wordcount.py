text = "The lab is open. The lab has thirty computers, and the lab closes at five."

counts = {}
for word in text.lower().split():
    word = word.strip(".,")
    counts[word] = counts.get(word, 0) + 1

# Highest count first; words with equal counts in alphabetical order
ranked = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
for word, count in ranked[:4]:
    print(f"{word:<8}{count}")
