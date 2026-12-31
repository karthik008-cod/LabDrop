#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n = 5;
    int *squares = malloc(n * sizeof *squares);
    if (squares == NULL) {
        printf("Memory allocation failed\n");
        return 1;
    }

    for (int i = 0; i < n; i++) squares[i] = (i + 1) * (i + 1);

    /* Grow the block. Use a second pointer in case realloc fails. */
    int *bigger = realloc(squares, 8 * sizeof *squares);
    if (bigger == NULL) { free(squares); return 1; }
    squares = bigger;
    for (int i = n; i < 8; i++) squares[i] = (i + 1) * (i + 1);

    for (int i = 0; i < 8; i++) printf("%d ", squares[i]);
    printf("\n");

    free(squares);
    squares = NULL;                       /* avoids a dangling pointer */
    return 0;
}
