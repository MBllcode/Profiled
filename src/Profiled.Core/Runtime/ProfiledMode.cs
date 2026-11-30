namespace Profiled.Core.Runtime;

public enum ProfiledMode
{
    // Reserved for reading older settings/state files. Activation never emits this value.
    Console,
    GamingProfile,
    Work
}
