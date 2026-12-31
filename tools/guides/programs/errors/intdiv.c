#include <stdio.h>

int main(void) {
    int total = 7, count = 2;
    float wrong = total / count;
    float right = (float)total / count;
    printf("wrong = %.2f, right = %.2f\n", wrong, right);
    return 0;
}
