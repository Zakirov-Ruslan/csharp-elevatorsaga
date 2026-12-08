using System.Diagnostics.CodeAnalysis;
using System.Text;
using System.Xml.Linq;

namespace CSharpElevatorSaga.Wasm;

/// <summary>Summary text for one API member, plus per-parameter descriptions.</summary>
internal sealed record MemberDocumentation(string Summary, IReadOnlyDictionary<string, string> Parameters);

/// <summary>
/// Reads the embedded Contracts XML documentation so editor tooltips describe the API without
/// duplicating the text. The document is parsed once, on first use.
/// </summary>
internal static class ApiDocumentation
{
    private const string ResourceName = "CSharpElevatorSaga.Contracts.xml";

    private static readonly Lazy<IReadOnlyDictionary<string, XElement>> Members = new(Load);

    public static string? TypeSummary(Type type) =>
        Find(type.FullName ?? type.Name, new HashSet<string>()) is { } element
            ? ToDocumentation(element)?.Summary
            : null;

    public static MemberDocumentation? Member(
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.Interfaces)] Type owner,
        string memberName) =>
        ToDocumentation(ResolveMember(owner, memberName));

    private static XElement? ResolveMember(
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.Interfaces)] Type owner,
        string memberName)
    {
        var element = Find($"{owner.FullName}.{memberName}", new HashSet<string>());
        if (element is not null)
        {
            return element;
        }

        foreach (var @interface in owner.GetInterfaces())
        {
            element = Find($"{@interface.FullName}.{memberName}", new HashSet<string>());
            if (element is not null)
            {
                return element;
            }
        }

        return null;
    }

    private static XElement? Find(string key, HashSet<string> visited)
    {
        if (!visited.Add(key) || !Members.Value.TryGetValue(key, out var member))
        {
            return null;
        }

        var inherit = member.Element("inheritdoc");
        return inherit is null
            ? member
            : inherit.Attribute("cref")?.Value is { } cref
                ? Find(Normalize(cref), visited)
                : null;
    }

    private static IReadOnlyDictionary<string, XElement> Load()
    {
        var map = new Dictionary<string, XElement>(StringComparer.Ordinal);
        var assembly = typeof(ApiDocumentation).Assembly;
        var resourceName = Array.Find(
            assembly.GetManifestResourceNames(),
            name => name.EndsWith(ResourceName, StringComparison.Ordinal));
        if (resourceName is null)
        {
            return map;
        }

        using var stream = assembly.GetManifestResourceStream(resourceName);
        if (stream is null)
        {
            return map;
        }

        var document = XDocument.Load(stream);
        foreach (var member in document.Descendants("member"))
        {
            if (member.Attribute("name")?.Value is { } id)
            {
                map[Normalize(id)] = member;
            }
        }

        return map;
    }

    private static MemberDocumentation? ToDocumentation(XElement? member)
    {
        if (member is null)
        {
            return null;
        }

        var parameters = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var parameter in member.Elements("param"))
        {
            if (parameter.Attribute("name")?.Value is { } name && Markdown(parameter) is { Length: > 0 } text)
            {
                parameters[name] = text;
            }
        }

        var summary = member.Element("summary") is { } element ? Markdown(element) : string.Empty;
        return summary.Length == 0 && parameters.Count == 0
            ? null
            : new MemberDocumentation(summary, parameters);
    }

    private static string Markdown(XElement element)
    {
        var builder = new StringBuilder();
        Append(builder, element);
        return CollapseWhitespace(builder.ToString());
    }

    private static void Append(StringBuilder builder, XElement element)
    {
        foreach (var node in element.Nodes())
        {
            switch (node)
            {
                case XText text:
                    builder.Append(text.Value);
                    break;
                case XElement child:
                    switch (child.Name.LocalName)
                    {
                        case "see":
                        case "seealso":
                            if (child.Attribute("cref")?.Value is { } cref)
                            {
                                builder.Append('`').Append(ShortName(Normalize(cref))).Append('`');
                            }
                            else if (child.Attribute("langword")?.Value is { } langword)
                            {
                                builder.Append('`').Append(langword).Append('`');
                            }

                            break;
                        case "paramref":
                            if (child.Attribute("name")?.Value is { } name)
                            {
                                builder.Append('`').Append(name).Append('`');
                            }

                            break;
                        case "c":
                            builder.Append('`').Append(CollapseWhitespace(child.Value)).Append('`');
                            break;
                        case "para":
                        case "br":
                            builder.Append('\n');
                            Append(builder, child);
                            builder.Append('\n');
                            break;
                        default:
                            Append(builder, child);
                            break;
                    }

                    break;
            }
        }
    }

    /// <summary>Strips the XML doc id prefix and any parameter list.</summary>
    private static string Normalize(string id)
    {
        var colon = id.IndexOf(':');
        var body = colon >= 0 ? id[(colon + 1)..] : id;
        var parenthesis = body.IndexOf('(');
        return parenthesis >= 0 ? body[..parenthesis] : body;
    }

    private static string ShortName(string key)
    {
        var dot = key.LastIndexOf('.');
        return dot >= 0 ? key[(dot + 1)..] : key;
    }

    private static string CollapseWhitespace(string text)
    {
        var lines = new List<string>();
        foreach (var line in text.Replace("\r", string.Empty).Split('\n'))
        {
            var words = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length > 0)
            {
                lines.Add(string.Join(' ', words));
            }
        }

        return string.Join('\n', lines);
    }
}
