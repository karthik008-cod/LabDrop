#include <stdio.h>
#include <string.h>

int isBalanced(const char *s) {
    char stack[100];
    int top = -1;

    for (int i = 0; s[i] != '\0'; i++) {
        char c = s[i];
        if (c == '(' || c == '[' || c == '{') {
            if (top == 99) return 0;
            stack[++top] = c;
        } else if (c == ')' || c == ']' || c == '}') {
            if (top == -1) return 0;               /* nothing to match */
            char open = stack[top--];
            if ((c == ')' && open != '(') ||
                (c == ']' && open != '[') ||
                (c == '}' && open != '{')) return 0;
        }
    }
    return top == -1;                              /* nothing left open */
}

int main(void) {
    const char *tests[] = {"(a+b)*[c-d]", "{(a+b)]", "((a+b)", "a+b)"};
    for (int i = 0; i < 4; i++)
        printf("%-12s : %s\n", tests[i], isBalanced(tests[i]) ? "balanced" : "not balanced");
    return 0;
}
