#include <stdio.h>

int square(int n);          /* declared, but never defined */

int main(void) {
    printf("%d\n", square(4));
    return 0;
}
