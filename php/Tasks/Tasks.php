<?php

namespace Tasks;

class Tasks
{
    public static function RunSpecific($name)
    {
        if ($name === 'help' || empty($name)) {
            self::listAvailableTasks();
            return;
        }

        // allow dotted paths
        $classPath = str_replace('.', '\\', $name);

        $classNamespace = '\\Tasks\\Tasks\\' . $classPath;

        if (class_exists($classNamespace)) {
            $instance = new $classNamespace();

            if (method_exists($instance, '_Run')) {
                $instance->_Run();
            } else {
                throw new \Exception("Method '_Run' not found in class $classNamespace");
            }
        } else {
            echo "Class $classNamespace not found.\n\n";
            self::listAvailableTasks();
        }
    }

    private static function listAvailableTasks()
    {
        echo "Available tasks:\n";

        $taskDir = __DIR__ . '/Tasks';
        if (!is_dir($taskDir)) {
            echo "No task directory found.\n";
            return;
        }

        $rii = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($taskDir)
        );

        foreach ($rii as $file) {
            if ($file->isDir()) continue;
            if (!preg_match('/^(.*)\.php$/', $file->getFilename())) continue;

            // build dotted name
            $rel = str_replace($taskDir . '/', '', $file->getPathname());
            $rel = substr($rel, 0, -4);
            $rel = str_replace('/', '.', $rel);

            echo " - $rel\n";
        }
    }
}
