#include <stdio.h>
#include <string.h>
#define N 8

long comparisons, moves;

void swap(int *a, int *b) { int t = *a; *a = *b; *b = t; moves++; }

void bubbleSort(int a[], int n) {
    for (int i = 0; i < n - 1; i++) {
        int swapped = 0;
        for (int j = 0; j < n - 1 - i; j++) {
            comparisons++;
            if (a[j] > a[j + 1]) { swap(&a[j], &a[j + 1]); swapped = 1; }
        }
        if (!swapped) return;          /* already sorted, stop early */
    }
}

void selectionSort(int a[], int n) {
    for (int i = 0; i < n - 1; i++) {
        int min = i;
        for (int j = i + 1; j < n; j++) {
            comparisons++;
            if (a[j] < a[min]) min = j;
        }
        if (min != i) swap(&a[i], &a[min]);
    }
}

void insertionSort(int a[], int n) {
    for (int i = 1; i < n; i++) {
        int key = a[i], j = i - 1;
        while (j >= 0) {
            comparisons++;
            if (a[j] <= key) break;
            a[j + 1] = a[j];           /* shift right */
            moves++;
            j--;
        }
        a[j + 1] = key;
    }
}

void quickSort(int a[], int low, int high) {
    if (low >= high) return;
    int pivot = a[high], i = low;
    for (int j = low; j < high; j++) {
        comparisons++;
        if (a[j] < pivot) {
            if (i != j) swap(&a[i], &a[j]);
            i++;
        }
    }
    if (i != high) swap(&a[i], &a[high]);
    quickSort(a, low, i - 1);
    quickSort(a, i + 1, high);
}

void quick(int a[], int n) { quickSort(a, 0, n - 1); }

void run(const char *name, void (*sort)(int[], int), const int input[]) {
    int a[N];
    memcpy(a, input, sizeof a);
    comparisons = moves = 0;
    sort(a, N);
    printf("%-10s %5ld %7ld    ", name, comparisons, moves);
    for (int i = 0; i < N; i++) printf("%d ", a[i]);
    printf("\n");
}

int main(void) {
    int mixed[N]  = {42, 17, 8, 99, 23, 4, 61, 35};
    int sorted[N] = {4, 8, 17, 23, 35, 42, 61, 99};
    const int *inputs[] = {mixed, sorted};
    const char *names[] = {"Mixed input", "Already sorted input"};

    for (int k = 0; k < 2; k++) {
        printf("%s\nAlgorithm  Comp.  Moves    Result\n", names[k]);
        run("Bubble", bubbleSort, inputs[k]);
        run("Selection", selectionSort, inputs[k]);
        run("Insertion", insertionSort, inputs[k]);
        run("Quick", quick, inputs[k]);
        printf("\n");
    }
    return 0;
}
