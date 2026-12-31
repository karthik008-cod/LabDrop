#include <stdio.h>

void swapByValue(int a, int b)    { int t = a; a = b; b = t; }
void swapByPointer(int *a, int *b) { int t = *a; *a = *b; *b = t; }

int main(void) {
    int x = 10, y = 20;

    swapByValue(x, y);
    printf("After swapByValue   : x = %d, y = %d\n", x, y);

    swapByPointer(&x, &y);
    printf("After swapByPointer : x = %d, y = %d\n", x, y);
    return 0;
}
