#include <stdio.h>

int linearSearch(const int a[], int n, int key, int *steps) {
    *steps = 0;
    for (int i = 0; i < n; i++) {
        (*steps)++;
        if (a[i] == key) return i;
    }
    return -1;
}

int binarySearch(const int a[], int n, int key, int *steps) {
    int low = 0, high = n - 1;
    *steps = 0;
    while (low <= high) {
        int mid = low + (high - low) / 2;    /* avoids overflow */
        (*steps)++;
        if (a[mid] == key) return mid;
        if (a[mid] < key) low = mid + 1;
        else high = mid - 1;
    }
    return -1;
}

int main(void) {
    int a[1000], steps1, steps2;
    int keys[] = {1, 500, 999, 1999, 2000};
    for (int i = 0; i < 1000; i++) a[i] = 2 * i + 1;     /* 1, 3, 5 ... 1999 */

    printf("Key    Index   Linear steps   Binary steps\n");
    for (int i = 0; i < 5; i++) {
        int found = linearSearch(a, 1000, keys[i], &steps1);
        binarySearch(a, 1000, keys[i], &steps2);
        printf("%-6d %5d %14d %14d\n", keys[i], found, steps1, steps2);
    }
    return 0;
}
