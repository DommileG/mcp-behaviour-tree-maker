using System.Collections.Generic;
using UnityEngine;

namespace Msm.Unity.AI.Core
{
    public sealed class Blackboard : MonoBehaviour
    {
        private readonly Dictionary<string, object> values = new Dictionary<string, object>();

        public void Set<T>(string key, T value)
        {
            values[key] = value;
        }

        public bool TryGet<T>(string key, out T value)
        {
            object raw;
            if (values.TryGetValue(key, out raw) && raw is T)
            {
                value = (T)raw;
                return true;
            }

            value = default(T);
            return false;
        }

        public T GetOrDefault<T>(string key, T fallback)
        {
            T value;
            return TryGet(key, out value) ? value : fallback;
        }

        public bool Has(string key)
        {
            return values.ContainsKey(key);
        }

        public void Remove(string key)
        {
            values.Remove(key);
        }

        public void ClearAll()
        {
            values.Clear();
        }
    }
}
