#include <stdio.h>
#define R1 2
#define C1 3
#define C2 2

int main(void) {
    int a[R1][C1] = {{1, 2, 3}, {4, 5, 6}};
    int b[C1][C2] = {{7, 8}, {9, 10}, {11, 12}};
    int c[R1][C2] = {{0}};             /* every element starts at 0 */

    for (int i = 0; i < R1; i++)
        for (int j = 0; j < C2; j++)
            for (int k = 0; k < C1; k++)
                c[i][j] += a[i][k] * b[k][j];

    printf("Product (%d x %d):\n", R1, C2);
    for (int i = 0; i < R1; i++) {
        for (int j = 0; j < C2; j++) printf("%5d", c[i][j]);
        printf("\n");
    }
    return 0;
}
