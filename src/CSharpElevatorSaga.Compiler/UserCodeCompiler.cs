using System.Collections.Immutable;
using System.Reflection;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Text;

namespace CSharpElevatorSaga.Compiler;

/// <summary>
/// Compiles player code against the Contracts assembly and the .NET reference assemblies,
/// entirely in-process so it can run inside browser WASM.
/// </summary>
public sealed class UserCodeCompiler
{
    private const string ContractsResourceName = "CSharpElevatorSaga.Contracts.dll";
    private const string ControllerInterfaceName = "CSharpElevatorSaga.Contracts.IElevatorController";

    private static readonly CSharpParseOptions ParseOptions =
        new(LanguageVersion.Latest, DocumentationMode.None, SourceCodeKind.Regular);

    private static readonly CSharpCompilationOptions CompilationOptions =
        new CSharpCompilationOptions(
                OutputKind.DynamicallyLinkedLibrary,
                optimizationLevel: OptimizationLevel.Release,
                allowUnsafe: false,
                concurrentBuild: false,
                deterministic: true,
                nullableContextOptions: NullableContextOptions.Enable)
            .WithSpecificDiagnosticOptions(WellKnownDiagnosticsToSilence);

    /// <summary>
    /// Diagnostics that are noise for a scratchpad: missing XML docs and unreachable warnings.
    /// </summary>
    private static readonly ImmutableDictionary<string, ReportDiagnostic> WellKnownDiagnosticsToSilence =
        new Dictionary<string, ReportDiagnostic>
        {
            ["CS1591"] = ReportDiagnostic.Suppress,
            ["CS0162"] = ReportDiagnostic.Suppress,
            ["CS0168"] = ReportDiagnostic.Suppress,
            ["CS0219"] = ReportDiagnostic.Suppress,
            ["CS1998"] = ReportDiagnostic.Suppress,
        }.ToImmutableDictionary();

    /// <summary>
    /// Implicit usings available to player code, so a controller compiles without a wall of usings.
    /// </summary>
    private const string Prelude = """
        global using System;
        global using System.Collections.Generic;
        global using System.Linq;
        global using System.Threading;
        global using System.Threading.Tasks;
        global using CSharpElevatorSaga.Contracts;

        """;

    private readonly MetadataReference _contractsReference;
    private readonly ImmutableArray<MetadataReference> _references;
    private readonly Dictionary<int, CompileResult> _cache = new();
    private readonly int _cacheCapacity;

    /// <summary>Creates a compiler using the Contracts assembly embedded next to the compiler.</summary>
    public UserCodeCompiler()
        : this(LoadEmbeddedContractsImage(), cacheCapacity: 8)
    {
    }

    /// <summary>
    /// Creates a compiler referencing the supplied Contracts assembly image. Passing the image
    /// explicitly keeps the reference in sync with the Contracts assembly loaded at runtime.
    /// </summary>
    public UserCodeCompiler(byte[] contractsAssemblyImage, int cacheCapacity = 8)
    {
        ArgumentNullException.ThrowIfNull(contractsAssemblyImage);
        if (contractsAssemblyImage.Length == 0)
        {
            throw new ArgumentException("Contracts assembly image is empty.", nameof(contractsAssemblyImage));
        }

        _cacheCapacity = Math.Max(1, cacheCapacity);
        _contractsReference = MetadataReference.CreateFromImage(contractsAssemblyImage);

        var builder = ImmutableArray.CreateBuilder<MetadataReference>(Basic.Reference.Assemblies.Net100.References.All.Length + 1);
        builder.AddRange(Basic.Reference.Assemblies.Net100.References.All);
        builder.Add(_contractsReference);
        _references = builder.MoveToImmutable();
    }

    /// <summary>The Contracts assembly loaded at runtime, used as the compile-time reference.</summary>
    public static byte[] LoadEmbeddedContractsImage()
    {
        var assembly = typeof(UserCodeCompiler).Assembly;
        using var stream = assembly.GetManifestResourceStream(ContractsResourceName)
            ?? throw new InvalidOperationException(
                $"Embedded resource '{ContractsResourceName}' not found. " +
                "The compiler project must embed the Contracts assembly as a resource.");

        using var buffer = new MemoryStream();
        stream.CopyTo(buffer);
        return buffer.ToArray();
    }

    /// <summary>Compiles <paramref name="code"/> and returns the emitted assembly plus diagnostics.</summary>
    public CompileResult Compile(string code)
    {
        code ??= string.Empty;
        var cacheKey = ComputeCacheKey(code);
        if (_cache.TryGetValue(cacheKey, out var cached))
        {
            return cached;
        }

        var result = CompileCore(code);
        if (_cache.Count >= _cacheCapacity)
        {
            _cache.Clear();
        }

        _cache[cacheKey] = result;
        return result;
    }

    private CompileResult CompileCore(string code)
    {
        var stopwatch = System.Diagnostics.Stopwatch.StartNew();

        var trees = new[]
        {
            CSharpSyntaxTree.ParseText(SourceText.From(Prelude, Encoding.UTF8), ParseOptions, "Prelude.g.cs"),
            CSharpSyntaxTree.ParseText(SourceText.From(code, Encoding.UTF8), ParseOptions, "PlayerCode.cs"),
        };

        var compilation = CSharpCompilation.Create(
            assemblyName: "CSharpElevatorSaga.UserCode",
            syntaxTrees: trees,
            references: _references,
            options: CompilationOptions);

        using var peStream = new MemoryStream();
        var emitResult = compilation.Emit(peStream);

        var diagnostics = CollectDiagnostics(emitResult.Diagnostics);
        if (!emitResult.Success)
        {
            stopwatch.Stop();
            return new CompileResult(false, null, null, diagnostics, stopwatch.ElapsedMilliseconds, fromCache: false);
        }

        var controllerType = FindControllerType(compilation);
        stopwatch.Stop();

        if (controllerType is null)
        {
            var missingImplementation = new CompilationDiagnostic(
                "SAGA001",
                "error",
                $"No class implements {ControllerInterfaceName}. Add a class that derives from ElevatorControllerBase or implements IElevatorController.",
                1,
                1,
                1,
                1);

            return new CompileResult(
                false,
                null,
                null,
                diagnostics.Append(missingImplementation).ToArray(),
                stopwatch.ElapsedMilliseconds,
                fromCache: false);
        }

        return new CompileResult(
            true,
            peStream.ToArray(),
            controllerType,
            diagnostics.Where(d => d.Severity == "error").ToArray(),
            stopwatch.ElapsedMilliseconds,
            fromCache: false);
    }

    private static IReadOnlyList<CompilationDiagnostic> CollectDiagnostics(ImmutableArray<Diagnostic> diagnostics)
    {
        var result = new List<CompilationDiagnostic>();
        foreach (var diagnostic in diagnostics)
        {
            if (diagnostic.IsSuppressed)
            {
                continue;
            }

            var severity = diagnostic.Severity switch
            {
                DiagnosticSeverity.Error => "error",
                DiagnosticSeverity.Warning => "warning",
                _ => "info",
            };

            var lineSpan = diagnostic.Location.IsInSource
                ? diagnostic.Location.GetLineSpan()
                : default;

            var hasLocation = diagnostic.Location.IsInSource;
            result.Add(new CompilationDiagnostic(
                diagnostic.Id,
                severity,
                diagnostic.GetMessage(),
                hasLocation ? lineSpan.StartLinePosition.Line + 1 : 0,
                hasLocation ? lineSpan.StartLinePosition.Character + 1 : 0,
                hasLocation ? lineSpan.EndLinePosition.Line + 1 : 0,
                hasLocation ? lineSpan.EndLinePosition.Character + 1 : 0));
        }

        return result;
    }

    private static string? FindControllerType(CSharpCompilation compilation)
    {
        var controllerInterface = compilation.GetTypeByMetadataName(ControllerInterfaceName);
        if (controllerInterface is null)
        {
            return null;
        }

        return FindInNamespace(compilation.Assembly.GlobalNamespace, controllerInterface);
    }

    private static string? FindInNamespace(INamespaceSymbol ns, INamedTypeSymbol controllerInterface)
    {
        foreach (var member in ns.GetMembers())
        {
            switch (member)
            {
                case INamespaceSymbol childNamespace:
                {
                    var found = FindInNamespace(childNamespace, controllerInterface);
                    if (found is not null)
                    {
                        return found;
                    }

                    break;
                }

                case INamedTypeSymbol type when IsConcreteController(type, controllerInterface):
                    return type.ToDisplayString(SymbolDisplayFormat.FullyQualifiedFormat).Replace("global::", string.Empty);
            }
        }

        return null;
    }

    private static bool IsConcreteController(INamedTypeSymbol type, INamedTypeSymbol controllerInterface)
    {
        if (type.TypeKind != TypeKind.Class || type.IsAbstract || type.IsStatic)
        {
            return false;
        }

        foreach (var @interface in type.AllInterfaces)
        {
            if (SymbolEqualityComparer.Default.Equals(@interface, controllerInterface))
            {
                return true;
            }
        }

        return false;
    }

    private static int ComputeCacheKey(string code)
    {
        // Simple deterministic string hash; collision risk is negligible for a per-session cache.
        unchecked
        {
            var hash = 17;
            foreach (var ch in code)
            {
                hash = (hash * 31) + ch;
            }

            return hash;
        }
    }
}
