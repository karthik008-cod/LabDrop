#include <stdio.h>

int reverseNumber(int n) {
    int rev = 0;
    while (n > 0) {
        rev = rev * 10 + n % 10;   /* append the last digit of n */
        n /= 10;                   /* drop that digit */
    }
    return rev;
}

int main(void) {
    int tests[] = {7, 121, 1200, 1331, 12345};

    for (int i = 0; i < 5; i++) {
        int rev = reverseNumber(tests[i]);
        printf("%5d reversed is %5d : %s\n", tests[i], rev,
               rev == tests[i] ? "palindrome" : "not a palindrome");
    }
    return 0;
}
