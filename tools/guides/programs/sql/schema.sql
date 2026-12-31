CREATE TABLE department (
    dept_id   INTEGER PRIMARY KEY,
    dept_name VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE student (
    roll_no INTEGER PRIMARY KEY,
    name    VARCHAR(40) NOT NULL,
    marks   INTEGER CHECK (marks BETWEEN 0 AND 100),
    dept_id INTEGER,
    FOREIGN KEY (dept_id) REFERENCES department(dept_id)
);

INSERT INTO department VALUES (1, 'CSE'), (2, 'ECE'), (3, 'MECH');

INSERT INTO student VALUES
    (101, 'Asha',  91, 1),
    (102, 'Ravi',  67, 1),
    (103, 'Meena', 78, 2),
    (104, 'Kiran', 55, 2),
    (105, 'Divya', NULL, 1),
    (106, 'Arjun', 82, NULL);
