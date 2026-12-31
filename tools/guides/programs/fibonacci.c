#include <stdio.h>

long calls = 0;

int fibRecursive(int n) {
    calls++;
    if (n < 2) return n;
    return fibRecursive(n - 1) + fibRecursive(n - 2);
}

int fibIterative(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        int next = a + b;
        a = b;
        b = next;
    }
    return a;
}

int main(void) {
    printf("First 10 terms: ");
    for (int i = 0; i < 10; i++) printf("%d ", fibIterative(i));
    printf("\n\n  n   fib(n)   recursive calls\n");

    int sizes[] = {5, 10, 20, 30};
    for (int i = 0; i < 4; i++) {
        calls = 0;
        int value = fibRecursive(sizes[i]);
        printf("%3d %8d %17ld\n", sizes[i], value, calls);
    }
    return 0;
}
