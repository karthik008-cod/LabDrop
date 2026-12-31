#include <stdio.h>

int main(void) {
    int a[] = {5, 12, 18, 23, 37, 41, 56, 72, 88, 91};
    int low = 0, high = 9, key = 23, step = 1;

    printf("Searching for %d\nStep  low  high  mid  a[mid]  Decision\n", key);
    while (low <= high) {
        int mid = low + (high - low) / 2;
        printf("%4d %4d %5d %4d %7d  ", step++, low, high, mid, a[mid]);
        if (a[mid] == key) { printf("found\n"); break; }
        if (a[mid] < key) { printf("go right\n"); low = mid + 1; }
        else              { printf("go left\n");  high = mid - 1; }
    }
    return 0;
}
