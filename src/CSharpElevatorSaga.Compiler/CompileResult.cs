using System.Collections.Immutable;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Text;

namespace CSharpElevatorSaga.Compiler;

/// <summary>
/// A single diagnostic reported by the C# compiler, shaped for the editor's marker API.
/// Lines and columns are 1-based. A line of <c>0</c> means "no source location".
/// </summary>
public sealed record CompilationDiagnostic(
    string Id,
    string Severity,
    string Message,
    int Line,
    int Column,
    int EndLine,
    int EndColumn);

/// <summary>Outcome of compiling player code.</summary>
public sealed class CompileResult
{
    internal CompileResult(
        bool success,
        byte[]? assemblyImage,
        string? controllerTypeName,
        IReadOnlyList<CompilationDiagnostic> diagnostics,
        long elapsedMilliseconds,
        bool fromCache)
    {
        Success = success;
        AssemblyImage = assemblyImage;
        ControllerTypeName = controllerTypeName;
        Diagnostics = diagnostics;
        ElapsedMilliseconds = elapsedMilliseconds;
        FromCache = fromCache;
    }

    public bool Success { get; }

    /// <summary>Raw PE image of the user assembly, ready for <c>Assembly.Load</c>.</summary>
    public byte[]? AssemblyImage { get; }

    /// <summary>Full name of the type implementing <c>IElevatorController</c>, if one exists.</summary>
    public string? ControllerTypeName { get; }

    public IReadOnlyList<CompilationDiagnostic> Diagnostics { get; }

    public long ElapsedMilliseconds { get; }

    public bool FromCache { get; }

    public string? FirstErrorMessage =>
        Diagnostics.FirstOrDefault(d => d.Severity == "error")?.Message;
}
