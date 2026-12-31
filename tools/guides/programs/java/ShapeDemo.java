abstract class Shape {
    private final String name;

    Shape(String name) { this.name = name; }

    abstract double area();

    void print() { System.out.printf("%-10s area = %.2f%n", name, area()); }
}

class Circle extends Shape {
    private final double radius;

    Circle(double radius) { super("Circle"); this.radius = radius; }

    @Override
    double area() { return Math.PI * radius * radius; }
}

class Rectangle extends Shape {
    private final double width, height;

    Rectangle(double width, double height) {
        super("Rectangle");
        this.width = width;
        this.height = height;
    }

    @Override
    double area() { return width * height; }
}

public class ShapeDemo {
    public static void main(String[] args) {
        Shape[] shapes = { new Circle(3), new Rectangle(4, 5) };
        for (Shape shape : shapes) shape.print();   // runs each object's own area()
    }
}
