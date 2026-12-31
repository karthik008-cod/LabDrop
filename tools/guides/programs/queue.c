#include <stdio.h>
#define SIZE 4

int queue[SIZE];
int front = 0, count = 0;

void enqueue(int value) {
    if (count == SIZE) { printf("enqueue %d : Queue is full\n", value); return; }
    int rear = (front + count) % SIZE;    /* wraps back to 0 */
    queue[rear] = value;
    count++;
    printf("enqueue %d : stored at index %d\n", value, rear);
}

void dequeue(void) {
    if (count == 0) { printf("dequeue    : Queue is empty\n"); return; }
    printf("dequeue    : removed %d from index %d\n", queue[front], front);
    front = (front + 1) % SIZE;
    count--;
}

int main(void) {
    enqueue(11); enqueue(22); enqueue(33); enqueue(44);
    enqueue(55);
    dequeue(); dequeue();
    enqueue(55); enqueue(66);

    printf("Front to rear: ");
    for (int i = 0; i < count; i++) printf("%d ", queue[(front + i) % SIZE]);
    printf("\n");
    return 0;
}
