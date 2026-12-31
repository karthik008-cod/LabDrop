#include <stdio.h>
#include <string.h>
#include <ctype.h>

void reverse(char s[]) {
    int left = 0, right = (int)strlen(s) - 1;
    while (left < right) {
        char temp = s[left];
        s[left++] = s[right];
        s[right--] = temp;
    }
}

int countVowels(const char s[]) {
    int count = 0;
    for (int i = 0; s[i] != '\0'; i++)
        if (strchr("aeiou", tolower((unsigned char)s[i]))) count++;
    return count;
}

int main(void) {
    char text[] = "Data Structures";
    printf("Original : %s\n", text);
    printf("Vowels   : %d\n", countVowels(text));
    reverse(text);
    printf("Reversed : %s\n", text);
    return 0;
}
