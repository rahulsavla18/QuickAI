import React, { useEffect, useState } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { Heart } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';

axios.defaults.baseURL = import.meta.env.VITE_BASE_URL;

const Community = () => {

  const [creations, setCreations] = useState([]);
  const { user } = useUser();
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(true);

  const fetchCreations = async () => {
    try {
      const { data } = await axios.get(
        '/api/user/get-published-creations',
        {
          headers: { Authorization: `Bearer ${await getToken()}` }
        }
      );

      if (data.success) {
        setCreations(data.creations);
      } else {
        toast.error(data.message);
      }

    } catch (error) {
      toast.error(error.message);
    }

    setLoading(false);
  };

  const imageLikeToggle = async (id) => {
    try {
      const { data } = await axios.post(
        '/api/user/toggle-like-creation',
        { id },
        {
          headers: { Authorization: `Bearer ${await getToken()}` }
        }
      );

      if (data.success) {

        // 🔥 Update state locally instead of refetching
        setCreations(prev =>
          prev.map(item => {
            if (item.id === id) {

              const userId = user.id;
              const currentLikes = item.likes || [];

              const updatedLikes = currentLikes.includes(userId)
                ? currentLikes.filter(u => u !== userId)
                : [...currentLikes, userId];

              return { ...item, likes: updatedLikes };
            }
            return item;
          })
        );

      } else {
        toast.error(data.message);
      }

    } catch (error) {
      toast.error(error.message);
    }
  };

  useEffect(() => {
    if (user) {
      fetchCreations();
    }
  }, [user]);

  return !loading ? (
    <div className='flex-1 h-full flex flex-col gap-4 p-6'>
      Creations
      <div className='bg-white h-full w-full rounded-xl overflow-y-scroll'>

        {creations.map((creation) => {

          const likesArray = creation.likes || [];
          const isLiked = user && likesArray.includes(user.id);

          return (
            <div
              key={creation.id}
              className='relative group inline-block pl-3 pt-3 w-full sm:max-w-1/2 lg:max-w-1/3'
            >
              <img
                src={creation.content}
                alt=""
                className='w-full h-full object-cover rounded-lg'
              />

              <div className='absolute bottom-0 top-0 right-0 left-3 flex gap-2 items-end justify-end group-hover:justify-between p-3 group-hover:bg-linear-to-b from-transparent to-black/80 text-white rounded-lg'>

                <p className='text-sm hidden group-hover:block'>
                  {creation.prompt}
                </p>

                <div className='flex gap-1 items-center'>
                  <p>{likesArray.length}</p>

                  <Heart
                    onClick={() => imageLikeToggle(creation.id)}
                    className={`min-w-5 h-5 hover:scale-110 cursor-pointer ${
                      isLiked
                        ? 'fill-red-500 text-red-600'
                        : 'text-white'
                    }`}
                  />
                </div>

              </div>
            </div>
          );
        })}

      </div>
    </div>
  ) : (
    <div className='flex justify-center items-center h-full'>
      <span className='w-10 h-10 my-1 rounded-full border-3 border-primary border-t-transparent animate-spin'></span>
    </div>
  )
};

export default Community;