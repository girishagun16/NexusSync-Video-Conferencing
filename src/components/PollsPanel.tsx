import React, { useState } from 'react';
import { Socket } from 'socket.io-client';
import { Vote, Plus, CheckCircle2, BarChart2 } from 'lucide-react';
import { MeetingPoll, User } from '../types';

interface PollsPanelProps {
  socket: Socket | null;
  currentUser: User | null;
  polls: MeetingPoll[];
  onClose?: () => void;
}

export const PollsPanel: React.FC<PollsPanelProps> = ({
  socket,
  currentUser,
  polls,
  onClose
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['Yes', 'No']);

  const handleAddOption = () => {
    if (options.length < 5) {
      setOptions(prev => [...prev, `Option ${prev.length + 1}`]);
    }
  };

  const handleOptionChange = (index: number, val: string) => {
    setOptions(prev => {
      const copy = [...prev];
      copy[index] = val;
      return copy;
    });
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !socket || !currentUser) return;

    const newPoll: MeetingPoll = {
      id: 'poll_' + Math.random().toString(36).substring(2, 9),
      question: question.trim(),
      options: options.filter(o => o.trim()).map((opt, i) => ({
        id: 'opt_' + i,
        text: opt.trim(),
        votes: []
      })),
      createdBy: currentUser.id,
      creatorName: currentUser.displayName,
      createdAt: Date.now(),
      isOpen: true
    };

    socket.emit('poll:create', newPoll);
    setQuestion('');
    setOptions(['Yes', 'No']);
    setIsCreating(false);
  };

  const handleVote = (pollId: string, optionId: string) => {
    if (!socket || !currentUser) return;
    socket.emit('poll:vote', {
      pollId,
      optionId,
      userId: currentUser.id
    });
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 border-l border-slate-800 text-slate-100 w-80 lg:w-96 select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-400">
            <Vote className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Meeting Polls &amp; Votes</h3>
            <span className="text-[11px] text-slate-400">Real-time group consensus</span>
          </div>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg text-sm"
          >
            ✕
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {isCreating ? (
          <form onSubmit={handleCreatePoll} className="p-4 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-3">
            <h4 className="text-xs font-bold text-slate-200">Create New Meeting Poll</h4>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Question</label>
              <input
                type="text"
                required
                value={question}
                onChange={e => setQuestion(e.target.value)}
                placeholder="e.g. Approve Q3 roadmap launch?"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400 block">Choices</label>
              {options.map((opt, i) => (
                <input
                  key={i}
                  type="text"
                  required
                  value={opt}
                  onChange={e => handleOptionChange(i, e.target.value)}
                  placeholder={`Option ${i + 1}`}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              ))}
              {options.length < 5 && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold mt-1"
                >
                  + Add another option
                </button>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow"
              >
                Launch Poll
              </button>
            </div>
          </form>
        ) : (
          <button
            onClick={() => setIsCreating(true)}
            className="w-full py-2.5 px-3 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" /> Create a Poll
          </button>
        )}

        {polls.length === 0 && !isCreating ? (
          <div className="h-48 flex flex-col items-center justify-center text-center p-4 text-slate-500">
            <BarChart2 className="w-8 h-8 mb-2 text-slate-600" />
            <p className="text-xs font-medium text-slate-400">No active polls</p>
            <p className="text-[11px] mt-1 text-slate-500">
              Create a poll to quickly gather feedback from team members.
            </p>
          </div>
        ) : (
          polls.map(poll => {
            const totalVotes = poll.options.reduce((sum, o) => sum + o.votes.length, 0);
            return (
              <div
                key={poll.id}
                className="p-4 bg-slate-800/60 border border-slate-700/60 rounded-2xl space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-100">{poll.question}</h4>
                  <span className="text-[10px] text-slate-400 shrink-0 font-medium">
                    {totalVotes} vote{totalVotes === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="space-y-2">
                  {poll.options.map(opt => {
                    const hasVoted = currentUser && opt.votes.includes(currentUser.id);
                    const percentage = totalVotes > 0 ? Math.round((opt.votes.length / totalVotes) * 100) : 0;

                    return (
                      <button
                        key={opt.id}
                        onClick={() => handleVote(poll.id, opt.id)}
                        className={`w-full p-2.5 rounded-xl border text-left relative overflow-hidden transition-all ${
                          hasVoted
                            ? 'border-indigo-500 bg-indigo-950/40 text-white'
                            : 'border-slate-700 bg-slate-900/60 hover:bg-slate-900 text-slate-200'
                        }`}
                      >
                        {/* Progress Bar background */}
                        <div
                          className="absolute inset-y-0 left-0 bg-indigo-600/20 transition-all duration-300"
                          style={{ width: `${percentage}%` }}
                        />

                        <div className="relative flex items-center justify-between text-xs font-medium z-10">
                          <span className="flex items-center gap-1.5">
                            {hasVoted && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />}
                            {opt.text}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">{percentage}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[10px] text-slate-500 flex justify-between">
                  <span>Created by {poll.creatorName}</span>
                  <span>{new Date(poll.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
