#include <stdio.h>

/* Returns 1 if n is prime, otherwise 0. */
int isPrime(int n) {
    if (n < 2) return 0;
    for (int i = 2; i <= n / i; i++)   /* same as i * i <= n, without overflow */
        if (n % i == 0) return 0;
    return 1;
}

int main(void) {
    int tests[] = {0, 1, 2, 9, 29, 97, 100};
    int count = sizeof tests / sizeof tests[0];

    for (int i = 0; i < count; i++)
        printf("%3d is %s\n", tests[i], isPrime(tests[i]) ? "prime" : "not prime");
    return 0;
}
