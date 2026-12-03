package com.pranicdoc.cph.support;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

/**
 * Finds source files for the tests that check the code itself. The sources are spread over the module
 * folders, which are siblings of the folder the tests run in.
 */
public final class SourceTree {

    private SourceTree() {}

    /** Every module's {@code src/<sourceSet>/java} folder. */
    public static List<Path> roots(String sourceSet) {
        try (Stream<Path> modules = Files.list(Path.of(".."))) {
            return modules.map(module -> module.resolve(Path.of("src", sourceSet, "java")))
                    .filter(Files::isDirectory)
                    .sorted()
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A file or folder of the main sources, by its path below {@code src/main/java}. */
    public static Path main(String first, String... more) {
        return find("main", Path.of(first, more));
    }

    /** A file or folder of the test sources, by its path below {@code src/test/java}. */
    public static Path test(String first, String... more) {
        return find("test", Path.of(first, more));
    }

    /** All module folders holding this package, as a package can have classes in more than one module. */
    public static List<Path> mainPackage(String first, String... more) {
        Path relative = Path.of(first, more);
        return roots("main").stream().map(root -> root.resolve(relative)).filter(Files::isDirectory).toList();
    }

    private static Path find(String sourceSet, Path relative) {
        return roots(sourceSet).stream()
                .map(root -> root.resolve(relative))
                .filter(Files::exists)
                .findFirst()
                // callers assert that the file exists, so a missing one is reported there
                .orElse(Path.of("src", sourceSet, "java").resolve(relative));
    }
}
