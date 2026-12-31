#include <stdio.h>

void show(int arr[]) {
    int *q = arr;                         /* arr is already just a pointer */
    printf("In show: sizeof q = %u (one pointer only)\n", (unsigned)sizeof q);
}

int main(void) {
    int marks[4] = {72, 85, 90, 64};
    int *p = marks;                       /* same as &marks[0] */

    for (int i = 0; i < 4; i++)
        printf("marks[%d] = %d, *(p + %d) = %d, offset = %u bytes\n",
               i, marks[i], i, *(p + i), (unsigned)((char *)(p + i) - (char *)p));

    printf("In main: sizeof marks = %u (whole array)\n", (unsigned)sizeof marks);
    show(marks);
    return 0;
}
