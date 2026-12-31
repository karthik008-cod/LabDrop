#include <stdio.h>
#define MAX 3

int stack[MAX];
int top = -1;

void push(int value) {
    if (top == MAX - 1) { printf("push %d : Stack overflow\n", value); return; }
    stack[++top] = value;
    printf("push %d : top index is now %d\n", value, top);
}

void pop(void) {
    if (top == -1) { printf("pop     : Stack underflow\n"); return; }
    printf("pop     : removed %d\n", stack[top--]);
}

int main(void) {
    push(10); push(20); push(30); push(40);
    pop(); pop(); pop(); pop();
    return 0;
}
